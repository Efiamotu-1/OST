import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

// A real Postgres in-process, with just enough of Supabase faked: the two API roles,
// its permissive default grants, and the request headers PostgREST exposes to SQL.
const SHIM = `
  create role anon nologin;
  create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`

const key = (c: string) => c.repeat(64)
const [KA, KB, KC] = [key('a'), key('b'), key('c')]
let A: string, B: string, C: string // public player ids
let db: PGlite

/** Runs a query the way the browser would: as the anon role, carrying that browser's key. */
async function as<T = any>(secret: string | null, sql: string, params: unknown[] = []) {
  await db.exec('set role anon')
  await db.query(`select set_config('request.headers', $1, false)`,
    [JSON.stringify(secret ? { 'x-player-key': secret } : {})])
  try {
    return (await db.query<T>(sql, params)).rows
  } finally {
    await db.exec('reset role')
  }
}
const rpc = async (user: string | null, call: string, params: unknown[] = []) =>
  ((await as<{ r: any }>(user, `select public.${call} as r`, params))[0]).r
const admin = async (sql: string) => (await db.query<any>(sql)).rows
const setToday = (day: string) =>
  db.exec(`create or replace function private.lagos_today() returns date
           language sql stable set search_path = '' as $$ select date '${day}' $$`)

beforeAll(async () => {
  db = new PGlite()
  await db.exec(SHIM)
  for (const f of readdirSync('supabase/migrations').sort())
    await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec(readFileSync('supabase/seed.sql', 'utf8'))
  A = await rpc(KA, 'register($1)', ['Ada'])
  B = await rpc(KB, 'register($1)', ['Bayo'])
  C = await rpc(KC, 'register($1)', ['Chidi'])
})

describe('seed', () => {
  it('has 30 words and 30 questions', async () => {
    const [r] = await admin(`select (select count(*) from private.words)::int w,
                                    (select count(*) from private.questions)::int q`)
    expect(r).toEqual({ w: 30, q: 30 })
  })
})

describe('pidgin word', () => {
  let answer: string
  const guess = (u: string, day: string, g: string) => rpc(u, 'submit_guess($1, $2)', [day, g])

  it('starts a new day at midnight Lagos (UTC+1)', async () => {
    const [r] = await admin(`select private.lagos_day('2026-12-14T22:59:59Z')::text a,
                                    private.lagos_day('2026-12-14T23:00:00Z')::text b`)
    expect(r).toEqual({ a: '2026-12-14', b: '2026-12-15' })
  })

  it('scores repeated letters correctly', async () => {
    const score = async (a: string, g: string) =>
      (await admin(`select private.score('${a}','${g}') s`))[0].s
    expect(await score('AMALA', 'AAAAA')).toBe('gxgxg')
    expect(await score('BELLE', 'LLAMA')).toBe('yyxxx')
    expect(await score('OKADA', 'AAOOO')).toBe('yyyxx')
    expect(await score('SHARP', 'SHARP')).toBe('ggggg')
  })

  it('hides words from players and anonymous visitors', async () => {
    for (const user of [KA, null]) {
      await expect(as(user, 'select * from private.words')).rejects.toThrow(/permission denied/)
      await expect(as(user, 'select * from private.daily_words')).rejects.toThrow(/permission denied/)
      await expect(as(user, `select private.word_for(current_date)`)).rejects.toThrow(/permission denied/)
    }
    await expect(rpc(null, 'get_word_today()')).rejects.toThrow(/not_signed_in/)
  })

  it('never returns the answer while the game is on', async () => {
    await setToday('2027-01-01')
    const first = await guess(KA, '2027-01-01', 'qqqqq')
    expect(first.status).toBe('playing')
    expect(first).not.toHaveProperty('answer')
    expect(await rpc(KA, 'get_word_today()')).not.toHaveProperty('meaning')
    answer = (await admin(`select w.word from private.daily_words d
      join private.words w on w.id = d.word_id where d.day = '2027-01-01'`))[0].word
  })

  it('rejects bad input, wrong days and direct writes', async () => {
    await expect(guess(KA, '2027-01-01', 'abc')).rejects.toThrow(/bad_guess/)
    await expect(guess(KA, '2027-01-02', 'QQQQQ')).rejects.toThrow(/day_changed/)
    await expect(as(KA, `update public.word_games set status = 'won'`)).rejects.toThrow(/permission denied/)
  })

  it('reveals the answer on a win, then stops accepting guesses', async () => {
    const won = await guess(KA, '2027-01-01', answer)
    expect(won).toMatchObject({ status: 'won', answer })
    expect(won.meaning).toBeTruthy()
    await expect(guess(KA, '2027-01-01', answer)).rejects.toThrow(/game_over/)
    expect(await rpc(KB, 'get_word_today()')).not.toHaveProperty('answer')
    expect(await as(KB, 'select * from public.word_games')).toHaveLength(0)
  })

  it('loses after six guesses', async () => {
    let state: any
    for (let i = 0; i < 6; i++) state = await guess(KB, '2027-01-01', 'QQQQQ')
    expect(state).toMatchObject({ status: 'lost', answer })
    await expect(guess(KB, '2027-01-01', 'QQQQQ')).rejects.toThrow(/game_over/)
  })

  it('keeps a streak until a day is missed', async () => {
    expect(await rpc(KA, 'get_word_streak()')).toEqual({ current: 1, best: 1 })
    await setToday('2027-01-02')
    expect((await rpc(KA, 'get_word_streak()')).current).toBe(1) // not played yet
    await guess(KA, '2027-01-02', 'QQQQQ')
    const word = (await admin(`select w.word from private.daily_words d
      join private.words w on w.id = d.word_id where d.day = '2027-01-02'`))[0].word
    expect(word).not.toBe(answer)
    await guess(KA, '2027-01-02', word)
    expect(await rpc(KA, 'get_word_streak()')).toEqual({ current: 2, best: 2 })
    await setToday('2027-01-04')
    expect(await rpc(KA, 'get_word_streak()')).toEqual({ current: 0, best: 2 })
  })
})

describe('our gist', () => {
  const DAY = '2027-02-01'
  let pairId: string
  const submit = (u: string, self: string, g: string, day = DAY) =>
    rpc(u, 'submit_gist($1, $2, $3)', [day, self, g])
  const answersSeenBy = (u: string | null) =>
    as<any>(u, 'select user_id, self_answer, guess from public.gist_answers')

  it('pairs exactly two people by invite code', async () => {
    await setToday(DAY)
    await rpc(KA, 'create_pair()')
    await rpc(KB, 'create_pair()') // B also tapped create; joining must still work
    const { inviteCode, partnerName } = await rpc(KA, 'get_gist_today()')
    expect(partnerName).toBeNull()
    await expect(rpc(KB, 'join_pair($1)', ['NOPE00'])).rejects.toThrow(/bad_code/)
    await rpc(KB, 'join_pair($1)', [inviteCode.toLowerCase()])
    await expect(rpc(KC, 'join_pair($1)', [inviteCode])).rejects.toThrow(/pair_full/)
    const a = await rpc(KA, 'get_gist_today()')
    const b = await rpc(KB, 'get_gist_today()')
    expect(a.partnerName).toBe('Bayo')
    expect(a.question).toBe(b.question)
    pairId = a.pairId
  })

  it('does not let B read A\'s answer before B submits', async () => {
    await submit(KA, 'SECRET-SELF', 'SECRET-GUESS')
    expect(await answersSeenBy(KB)).toHaveLength(0)
    expect(await as(KB, `select * from public.gist_answers where user_id = $1`, [A])).toHaveLength(0)
    expect(await as(KB, `select count(*)::int n from public.gist_answers
      where self_answer like 'SECRET%'`)).toEqual([{ n: 0 }])
    const state = await rpc(KB, 'get_gist_today()')
    expect(state.partnerSubmitted).toBe(true)
    expect(JSON.stringify(state)).not.toContain('SECRET')
    expect(await answersSeenBy(KA)).toHaveLength(1) // A still sees their own
  })

  it('blocks outsiders, anonymous visitors, forged writes and early marks', async () => {
    expect(await answersSeenBy(KC)).toHaveLength(0)
    expect(await answersSeenBy(null)).toHaveLength(0)
    expect(await answersSeenBy(key('z'))).toHaveLength(0) // a made-up key
    expect(await answersSeenBy(A)).toHaveLength(0) // a partner's public id is not their key
    await expect(as(KB, 'select * from private.player_keys')).rejects.toThrow(/permission denied/)
    await expect(as(KB, `insert into public.gist_answers (pair_id, day, user_id, self_answer, guess)
      values ($1, $2, $3, 'x', 'x')`, [pairId, DAY, B])).rejects.toThrow(/permission denied/)
    await expect(as(KB, `insert into public.pair_members values ($1, $2, 1)`, [pairId, C]))
      .rejects.toThrow(/permission denied/)
    await expect(as(KB, `insert into public.gist_marks values ($1, $2, $3, true)`, [pairId, DAY, B]))
      .rejects.toThrow(/row-level security/)
  })

  it('reveals to both once both have submitted, and locks answers', async () => {
    await submit(KB, 'bayo self', 'bayo guess')
    expect(await answersSeenBy(KA)).toHaveLength(2)
    expect(await answersSeenBy(KB)).toHaveLength(2)
    expect(await answersSeenBy(KC)).toHaveLength(0)
    await expect(submit(KB, 'changed', 'changed')).rejects.toThrow(/already_submitted/)
    await expect(as(KB, `update public.gist_answers set guess = 'x'`)).rejects.toThrow(/permission denied/)
  })

  it('lets each player mark only as themselves', async () => {
    const mark = (u: string, marker: string, ok: boolean) => as(u,
      `insert into public.gist_marks values ($1, $2, $3, $4)
       on conflict (pair_id, day, marker_id) do update set correct = excluded.correct`,
      [pairId, DAY, marker, ok])
    await mark(KA, A, true)
    await mark(KA, A, false)
    await expect(mark(KA, B, true)).rejects.toThrow(/row-level security/)
    expect(await as(KB, 'select marker_id, correct from public.gist_marks'))
      .toEqual([{ marker_id: A, correct: false }])
  })

  it('keeps a half-finished past day hidden for good', async () => {
    await setToday('2027-02-02')
    await rpc(KA, 'get_gist_today()')
    await submit(KA, 'lonely', 'lonely', '2027-02-02')
    await setToday('2027-02-03')
    await expect(submit(KB, 'late', 'late', '2027-02-02')).rejects.toThrow(/day_changed/)
    expect(await as(KB, `select * from public.gist_answers where day = '2027-02-02'`)).toHaveLength(0)
    expect(await as(KB, 'select * from public.gist_days')).toHaveLength(2)
  })
})
