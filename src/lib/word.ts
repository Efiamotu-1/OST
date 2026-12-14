import type { Yarn } from './api'

/** Spoiler-free: one square per try, no letters. */
export function shareText(s: Yarn, run: number) {
  const misses = s.guesses.length - (s.status === 'won' ? 1 : 0)
  const squares = '🟥'.repeat(misses) + (s.status === 'won' ? '🟩' : '')
  const score = s.status === 'won' ? s.guesses.length : 'X'
  const fire = run > 1 ? ` 🔥${run} in a row` : ''
  return `Our Small Thing · Yarn Am\n${score}/4${fire}\n${squares}`
}
