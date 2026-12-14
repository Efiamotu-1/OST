import type { Mark, WordState } from './api'

const rank: Record<Mark, number> = { x: 0, y: 1, g: 2 }

/** Best colour seen so far for each letter, for the on-screen keyboard. */
export function keyColours(guesses: string[], marks: string[]) {
  const best: Record<string, Mark> = {}
  guesses.forEach((guess, row) =>
    [...guess].forEach((letter, i) => {
      const mark = marks[row][i] as Mark
      if (!best[letter] || rank[mark] > rank[best[letter]]) best[letter] = mark
    }),
  )
  return best
}

const squares: Record<Mark, string> = { g: '🟩', y: '🟨', x: '⬜' }

/** Spoiler-free: colours only, never letters. */
export function shareText(s: WordState, streak: number) {
  const score = s.status === 'won' ? s.marks.length : 'X'
  const grid = s.marks.map((row) => [...row].map((m) => squares[m as Mark]).join('')).join('\n')
  const fire = streak > 1 ? ` 🔥${streak}` : ''
  return `Our Small Thing · Pidgin Word ${s.day}\n${score}/6${fire}\n\n${grid}`
}
