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
  it('has 90 words and 30 questions', async () => {
    const [r] = await admin(`select (select count(*) from private.words)::int w,
                                    (select count(*) from private.questions)::int q`)
    expect(r).toEqual({ w: 90, q: 30 })
  })
})

describe('yarn am, endless rounds', () => {
  const guess = (u: string, id: string, g: string) => rpc(u, 'guess_yarn($1, $2)', [id, g])
  const next = (u: string, id: string) => rpc(u, 'next_yarn($1)', [id])
  const answerOf = async (id: string) => (await admin(`select w.word from public.word_games g
    join private.words w on w.id = g.word_id where g.id = '${id}'`))[0].word as string
  const wrong = (word: string) => 'Q'.repeat(word.length)
  const win = async (u: string, id: string) => guess(u, id, (await answerOf(id)).toLowerCase())

  it('starts a new day at midnight Lagos (UTC+1)', async () => {
    const [r] = await admin(`select private.lagos_day('2026-12-14T22:59:59Z')::text a,
                                    private.lagos_day('2026-12-14T23:00:00Z')::text b`)
    expect(r).toEqual({ a: '2026-12-14', b: '2026-12-15' })
  })

  it('has no clue that gives its own word away', async () => {
    const bad = await admin(`select word from private.words
      where strpos(upper(example), word) = 0 or strpos(upper(meaning), word) > 0`)
    expect(bad).toEqual([])
  })

  it('unlocks one clue per miss and only then the answer', async () => {
    let s = await rpc(KA, 'get_yarn()')
    expect(Object.keys(s).sort()).toEqual(['guesses', 'id', 'language', 'length', 'sentence', 'status'])
    const word = await answerOf(s.id)
    expect(s.sentence).toContain('___')
    s = await guess(KA, s.id, wrong(word))
    expect(s.hint).toBeTruthy()
    expect(s).not.toHaveProperty('firstLetter')
    s = await guess(KA, s.id, wrong(word))
    expect(s.firstLetter).toBe(word[0])
    s = await guess(KA, s.id, wrong(word))
    expect(s.lastLetter).toBe(word.at(-1))
    expect(s).not.toHaveProperty('answer')
    s = await guess(KA, s.id, wrong(word))
    expect(s).toMatchObject({ status: 'lost', answer: word })
    await expect(guess(KA, s.id, word)).rejects.toThrow(/game_over/)
  })

  it('keeps going for as many rounds as the player likes, without repeats', async () => {
    let s = await rpc(KA, 'get_yarn()') // still the finished result
    expect(s.status).toBe('lost')
    const seen = new Set<string>([await answerOf(s.id)])
    for (let i = 0; i < 5; i++) {
      const after = s.id
      s = await next(KA, after)
      expect((await next(KA, after)).id).toBe(s.id) // a double tap starts one round
      expect((await next(KA, s.id)).id).toBe(s.id) // cannot skip a round in play
      seen.add(await answerOf(s.id))
      await win(KA, s.id)
    }
    expect(seen.size).toBe(6)
    expect(await rpc(KA, 'get_yarn_score()')).toEqual({ current: 5, best: 5, solved: 5, played: 6 })
  })

  it('lets a player give up, which ends the run', async () => {
    const last = await rpc(KA, 'get_yarn()')
    const s = await next(KA, last.id)
    expect(await rpc(KA, 'give_up_yarn($1)', [s.id])).toMatchObject({ status: 'lost' })
    expect(await rpc(KA, 'get_yarn_score()')).toMatchObject({ current: 0, best: 5 })
    await expect(rpc(KA, 'give_up_yarn($1)', [s.id])).rejects.toThrow(/game_over/)
  })

  it('keeps each player to their own rounds', async () => {
    const mine = await rpc(KB, 'get_yarn()')
    await expect(guess(KA, mine.id, 'QQQ')).rejects.toThrow(/game_over/)
    await expect(guess(KB, mine.id, 'QQ')).rejects.toThrow(/bad_length/)
    await win(KB, mine.id)
    for (const t of ['public.word_games', 'private.words', 'private.sent_puzzles'])
      await expect(as(KA, `select * from ${t}`)).rejects.toThrow(/permission denied/)
    await expect(rpc(null, 'get_yarn()')).rejects.toThrow(/not_signed_in/)
  })

  it('needs a partner to send a puzzle', async () => {
    await expect(rpc(KC, 'send_yarn($1,$2,$3,$4,$5)', ['english', 'hug', 'A hug', 'Arms', 'Hi']))
      .rejects.toThrow(/no_partner/)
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

describe('yarn am, sent by your person', () => {
  const send = (u: string, word: string, sentence: string, hint = 'A clue', note = 'SECRET-NOTE', lang = 'pidgin') =>
    rpc(u, 'send_yarn($1,$2,$3,$4,$5)', [lang, word, sentence, hint, note])
  const next = async (u: string) => rpc(u, 'next_yarn($1)', [(await rpc(u, 'get_yarn()')).id])

  it('checks the puzzle before accepting it', async () => {
    await expect(send(KA, 'ab', 'ab')).rejects.toThrow(/bad_word/)
    await expect(send(KA, 'suya', 'No clue here')).rejects.toThrow(/word_missing/)
    await expect(send(KA, 'suya', 'Buy suya', 'It is suya')).rejects.toThrow(/gives_away/)
    await expect(send(KA, 'suya', 'Buy suya', 'Meat', 'n', 'french')).rejects.toThrow(/check constraint/)
  })

  it('queues several and serves them in order, without revealing word or note', async () => {
    await send(KA, 'suya', 'Abeg buy me Suya tonight')
    await send(KA, 'moon', 'Look at the moon', 'Night light', 'second', 'english')
    expect(await rpc(KB, 'peek_yarn()')).toEqual({ playing: false, waiting: 2, partnerName: 'Ada' })
    const s = await next(KB)
    expect(s).toMatchObject({ from: 'Ada', language: 'pidgin', sentence: 'Abeg buy me ___ tonight' })
    expect(JSON.stringify([s, await rpc(KB, 'get_mailbox()')])).not.toMatch(/SECRET|SUYA/i)
  })

  it('opens the note only when solved, and tells the author how it went', async () => {
    const { id } = await rpc(KB, 'get_yarn()')
    expect(await rpc(KB, 'guess_yarn($1,$2)', [id, 'QQQQ'])).not.toHaveProperty('note')
    expect(await rpc(KB, 'guess_yarn($1,$2)', [id, 'suya'])).toMatchObject({ status: 'won', note: 'SECRET-NOTE' })
    expect((await rpc(KA, 'get_mailbox()')).last).toMatchObject({ word: 'SUYA', status: 'won', guesses: ['QQQQ', 'SUYA'] })
    expect((await rpc(KB, 'get_mailbox()')).notes).toHaveLength(1)
  })

  it('keeps the note sealed on give up', async () => {
    const s = await next(KB)
    expect(s).toMatchObject({ language: 'english', sentence: 'Look at the ___' })
    const lost = await rpc(KB, 'give_up_yarn($1)', [s.id])
    expect(lost).toMatchObject({ answer: 'MOON' })
    expect(lost).not.toHaveProperty('note')
    expect((await next(KB))).not.toHaveProperty('from') // queue empty: back to the word list
  })
})
