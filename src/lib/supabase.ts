import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const configured = Boolean(url && key)

const STORAGE_KEY = 'our-small-thing-player'

/** A secret made once and kept in this browser: it is how the database knows who is playing. */
function playerKey() {
  let secret = localStorage.getItem(STORAGE_KEY)
  if (!secret) {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    secret = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(STORAGE_KEY, secret)
  }
  return secret
}

export const supabase = createClient(url || 'http://localhost:54321', key || 'missing', {
  auth: { persistSession: false, autoRefreshToken: false }, // Supabase Auth is not used
  global: { headers: { 'x-player-key': playerKey() } },
})

const messages: Record<string, string> = {
  day_changed: 'A new day don start! Refreshing…',
  game_over: 'You don finish today’s word.',
  bad_length: 'Fill every letter box.',
  too_many: 'You get 20 waiting already. Let them play small.',
  no_partner: 'Pair with your person first.',
  bad_word: 'Use one word of 3 to 12 letters.',
  word_missing: 'Your sentence must use the word.',
  gives_away: 'The clue gives the word away.',
  bad_code: 'That code no correct. Check am again.',
  pair_full: 'That pair don full.',
  already_paired: 'You don already pair with somebody.',
  already_submitted: 'You don already answer today.',
}
export const friendly = (e: unknown) => {
  const msg = (e as { message?: string })?.message ?? ''
  return messages[msg] ?? (msg || 'Something no work. Try again.')
}

/** Unwraps a Supabase result, throwing so TanStack Query sees the error. */
export async function unwrap<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw error
  return data
}
