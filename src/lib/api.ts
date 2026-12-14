import { supabase, unwrap } from './supabase'

export type Mark = 'g' | 'y' | 'x'
export type WordState = {
  day: string
  guesses: string[]
  marks: string[]
  status: 'playing' | 'won' | 'lost'
  answer?: string
  meaning?: string
  example?: string
}
export type Streak = { current: number; best: number }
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

export const getWord = () => unwrap(supabase.rpc('get_word_today')) as Promise<WordState>
export const getStreak = () => unwrap(supabase.rpc('get_word_streak')) as Promise<Streak>
export const submitGuess = (day: string, guess: string) =>
  unwrap(supabase.rpc('submit_guess', { p_day: day, p_guess: guess })) as Promise<WordState>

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
