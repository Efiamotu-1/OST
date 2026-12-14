import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Flame, Header, Icon, Loading, Page, Problem } from '../components/ui'
import { getStreak, getWord, submitGuess, type Mark, type WordState } from '../lib/api'
import { keyColours, shareText } from '../lib/word'

const tone: Record<Mark, string> = {
  g: 'bg-leaf border-leaf text-white',
  y: 'bg-marigold border-marigold text-ink',
  x: 'bg-stone border-stone text-white',
}
const meaningOf: Record<Mark, string> = { g: 'correct', y: 'wrong spot', x: 'not in word' }
const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']

export function Word() {
  const client = useQueryClient()
  const word = useQuery({ queryKey: ['word'], queryFn: getWord, refetchInterval: 60_000 })
  const streak = useQuery({ queryKey: ['streak'], queryFn: getStreak })
  const [typed, setTyped] = useState('')
  const [copied, setCopied] = useState(false)
  const [fresh, setFresh] = useState(-1) // the row just scored, which flips over
  const [short, setShort] = useState(false)

  const submit = useMutation({
    mutationFn: (guess: string) => submitGuess(word.data!.day, guess),
    onSuccess: (state) => {
      setTyped('')
      setFresh(state.guesses.length - 1)
      client.setQueryData(['word'], state)
      client.invalidateQueries({ queryKey: ['streak'] })
    },
    onError: () => client.invalidateQueries({ queryKey: ['word'] }),
  })

  const playing = word.data?.status === 'playing'
  const busy = submit.isPending
  const press = useCallback(
    (key: string) => {
      if (!playing || busy) return
      setShort(false)
      if (key === 'ENTER') { if (typed.length === 5) submit.mutate(typed); else setShort(true) }
      else if (key === 'BACKSPACE') setTyped((t) => t.slice(0, -1))
      else if (/^[A-Z]$/.test(key)) setTyped((t) => (t + key).slice(0, 5))
    },
    [playing, busy, typed, submit],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Enter') e.preventDefault() // don't also click a focused key
      press(e.key.toUpperCase())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press])

  if (!word.data) return word.error ? <Page title="Pidgin Word"><Problem error={word.error} /></Page> : <Loading />
  const s = word.data
  const current = streak.data?.current ?? 0
  const board = <Board state={s} typed={typed} fresh={fresh} shake={short} />

  async function share() {
    const text = shareText(s, current)
    if (navigator.share) await navigator.share({ text }).catch(() => {})
    else { await navigator.clipboard.writeText(text); setCopied(true) }
  }

  if (s.status !== 'playing') {
    return (
      <Page title="Pidgin Word" aside={<Flame count={current} />}>
        <div className="mx-auto w-full max-w-60">{board}</div>
        <section className="card rise flex flex-col gap-4 text-center" aria-live="polite">
          <div>
            <p className={`eyebrow ${s.status === 'won' ? 'text-leaf' : 'text-tomato'}`}>
              {s.status === 'won' ? 'You try! 🎉' : 'E no easy. Tomorrow go better.'}
            </p>
            <h2 className="mt-1 text-4xl tracking-[0.12em]">{s.answer}</h2>
            <p className="mt-1 text-lg">{s.meaning}</p>
          </div>
          <p className="rounded-2xl bg-cream px-4 py-3 font-semibold italic">“{s.example}”</p>
          <p className="text-sm font-bold text-muted">Streak {current} · best {streak.data?.best ?? 0}</p>
          <div className="flex flex-col gap-2">
            <button className="btn" onClick={share}>
              <Icon name="share" />{copied ? 'Copied!' : 'Share result'}
            </button>
            <a className="btn bg-leaf" target="_blank" rel="noreferrer"
              href={`https://wa.me/?text=${encodeURIComponent(shareText(s, current))}`}>
              Send on WhatsApp
            </a>
          </div>
        </section>
      </Page>
    )
  }

  const colours = keyColours(s.guesses, s.marks)
  const problem = submit.error ?? (short ? { message: 'bad_guess' } : null)
  return (
    <main className="mx-auto flex h-dvh max-w-md flex-col gap-3 px-2 pt-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="px-2"><Header title="Pidgin Word" aside={<Flame count={current} />} /></div>
      {/* The board takes whatever height is left, so the keyboard never scrolls away. */}
      <div className="relative min-h-0 flex-1 [container-type:size]">
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-[min(100cqw-1rem,calc((100cqh)*5/6),20rem)]">{board}</div>
        </div>
        <div className="absolute inset-x-4 top-1"><Problem error={problem} /></div>
      </div>
      <div className="flex flex-col gap-1.5" aria-busy={busy}>
        {ROWS.map((row, r) => (
          <div key={row} className={`flex justify-center gap-1 ${r === 1 ? 'px-4' : ''}`}>
            {r === 2 && <Key name="Enter" wide onPress={() => press('ENTER')}>Enter</Key>}
            {[...row].map((k) => (
              <Key key={k} name={k} mark={colours[k]} onPress={() => press(k)}>{k}</Key>
            ))}
            {r === 2 && <Key name="Delete" wide onPress={() => press('BACKSPACE')}><Icon name="delete" /></Key>}
          </div>
        ))}
      </div>
    </main>
  )
}

function Board({ state, typed, fresh, shake }: { state: WordState; typed: string; fresh: number; shake: boolean }) {
  return (
    <div className="[container-type:inline-size]">
      <div className="grid gap-1.5">
        {Array.from({ length: 6 }, (_, row) => {
          const active = row === state.guesses.length && state.status === 'playing'
          const guess = state.guesses[row] ?? (active ? typed : '')
          return (
            <div key={row} className={`grid grid-cols-5 gap-1.5 ${active && shake ? 'shake' : ''}`}>
              {Array.from({ length: 5 }, (_, i) => {
                const mark = state.marks[row]?.[i] as Mark | undefined
                const letter = guess[i] ?? ''
                return (
                  <div key={i + letter + (mark ?? '')} role="img"
                    aria-label={mark ? `${letter}, ${meaningOf[mark]}` : letter || 'empty'}
                    style={row === fresh ? { animationDelay: `${i * 0.12}s` } : undefined}
                    className={`flex aspect-square items-center justify-center rounded-xl border-2 font-display text-[11cqw] leading-none font-bold ${
                      mark ? `${tone[mark]} ${row === fresh ? 'flip' : ''}`
                      : letter ? 'pop border-ink/60 bg-white' : 'border-ink/10 bg-white/70'}`}>
                    {letter}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Key({ name, mark, wide, onPress, children }: {
  name: string; mark?: Mark; wide?: boolean; onPress: () => void; children: ReactNode
}) {
  return (
    <button type="button" onClick={onPress} aria-label={mark ? `${name}, ${meaningOf[mark]}` : name}
      className={`flex h-13 touch-manipulation items-center justify-center rounded-lg border font-extrabold shadow-[0_2px_0_rgb(34_26_69/0.18)] transition-transform active:translate-y-0.5 active:shadow-none ${
        wide ? 'flex-[1.6] text-xs uppercase' : 'min-w-0 flex-1 text-lg'} ${mark ? tone[mark] : 'border-ink/10 bg-white'}`}>
      {children}
    </button>
  )
}
