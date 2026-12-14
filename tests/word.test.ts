import { describe, expect, it } from 'vitest'
import { shareText } from '../src/lib/word'

describe('share text', () => {
  it('shows tries and score but never the word', () => {
    const text = shareText(
      { id: '1', language: 'pidgin', sentence: 'x ___', length: 4, guesses: ['ZOBO', 'SUYA'], status: 'won', answer: 'SUYA' }, 3)
    expect(text).toContain('2/4 🔥3 in a row\n🟥🟩')
    expect(text).not.toMatch(/SUYA|ZOBO/)
  })
})
