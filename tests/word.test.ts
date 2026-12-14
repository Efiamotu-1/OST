import { describe, expect, it } from 'vitest'
import { keyColours, shareText } from '../src/lib/word'

describe('keyboard colours', () => {
  it('keeps the best colour for a letter', () => {
    expect(keyColours(['ABCDE', 'BAAAA'], ['yxxxx', 'xgxxx'])).toMatchObject({ A: 'g', B: 'x' })
  })
})

describe('share grid', () => {
  it('shows colours and score but no letters from the game', () => {
    const text = shareText(
      { day: '2027-01-01', guesses: ['QQQQQ', 'WETIN'], marks: ['xxyxx', 'ggggg'], status: 'won', answer: 'WETIN' },
      3,
    )
    expect(text).toContain('2/6 🔥3')
    expect(text).toContain('⬜⬜🟨⬜⬜\n🟩🟩🟩🟩🟩')
    expect(text).not.toMatch(/WETIN|QQQQQ/)
  })
})
