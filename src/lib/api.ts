import { supabase, unwrap } from './supabase'

export type Status = 'playing' | 'won' | 'lost'
export type Language = 'pidgin' | 'english'
export type Yarn = {
  id: string
  language: Language
  from?: string // set when your partner wrote it
  sentence: string
  length: number
  guesses: string[]
  status: Status
  hint?: string
  firstLetter?: string
  lastLetter?: string
  answer?: string
  note?: string
}
export type Peek = { playing: boolean; waiting: number; partnerName: string | null }
export type Draft = { language: Language; word: string; sentence: string; hint: string; note: string }
export type Mailbox = {
  partnerName: string | null
  waiting: number
  last: { word: string; status: Status; guesses: string[] } | null
  notes: { id: string; day: string; word: string; note: string; from: string }[]
}
export type Score = { current: number; best: number; solved: number; played: number }
export type GistToday = {
  day: string
  pairId: string | null
  inviteCode?: string
  partnerId?: string
  partnerName?: string | null
  question?: string
  partnerSubmitted?: boolean
}
export type Answer = { day: string; user_id: string; self_answer: string; guess: string }
export type Verdict = { day: string; marker_id: string; correct: boolean }
export type Day = { day: string; question: string }

export const getName = async (id: string) =>
  (await unwrap(supabase.from('profiles').select('display_name').eq('id', id).maybeSingle()))
    ?.display_name as string | undefined

export const getYarn = () => unwrap(supabase.rpc('get_yarn')) as Promise<Yarn>
export const nextYarn = (after: string) => unwrap(supabase.rpc('next_yarn', { p_after: after })) as Promise<Yarn>
export const guessYarn = (game: string, guess: string) =>
  unwrap(supabase.rpc('guess_yarn', { p_game: game, p_guess: guess })) as Promise<Yarn>
export const giveUpYarn = (game: string) => unwrap(supabase.rpc('give_up_yarn', { p_game: game })) as Promise<Yarn>
export const peekYarn = () => unwrap(supabase.rpc('peek_yarn')) as Promise<Peek>
export const getScore = () => unwrap(supabase.rpc('get_yarn_score')) as Promise<Score>
export const getMailbox = () => unwrap(supabase.rpc('get_mailbox')) as Promise<Mailbox>
export const sendYarn = (d: Draft) =>
  unwrap(supabase.rpc('send_yarn', {
    p_language: d.language, p_word: d.word, p_sentence: d.sentence, p_hint: d.hint, p_note: d.note,
  }))
export const getGist = () => unwrap(supabase.rpc('get_gist_today')) as Promise<GistToday>
export const createPair = () => unwrap(supabase.rpc('create_pair'))
export const joinPair = (code: string) => unwrap(supabase.rpc('join_pair', { p_code: code }))
export const submitGist = (day: string, self: string, guess: string) =>
  unwrap(supabase.rpc('submit_gist', { p_day: day, p_self: self, p_guess: guess }))

// Row Level Security decides what comes back: the partner's row only after both submit.
export const getAnswers = async (day?: string) => {
  const q = supabase.from('gist_answers').select('day,user_id,self_answer,guess')
  return (await unwrap(day ? q.eq('day', day) : q)) as Answer[]
}
export const getVerdicts = async (day?: string) => {
  const q = supabase.from('gist_marks').select('day,marker_id,correct')
  return (await unwrap(day ? q.eq('day', day) : q)) as Verdict[]
}
export const getDays = async () =>
  (await unwrap(
    supabase.from('gist_days').select('day,question').order('day', { ascending: false }),
  )) as Day[]
export const setVerdict = (pairId: string, day: string, markerId: string, correct: boolean) =>
  unwrap(
    supabase.from('gist_marks').upsert({ pair_id: pairId, day, marker_id: markerId, correct }),
  )
