import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { Flame, Icon, Loading, Page, Problem } from '../components/ui'
import { getScore, getYarn, giveUpYarn, guessYarn, nextYarn, type Score, type Yarn } from '../lib/api'
import { shareText } from '../lib/word'

export function Word() {
  // No background refetching: a round only changes when this player does something.
  const yarn = useQuery({ queryKey: ['yarn'], queryFn: getYarn, staleTime: 0, refetchOnWindowFocus: false })
  const score = useQuery({ queryKey: ['score'], queryFn: getScore })
  const current = score.data?.current ?? 0
  if (!yarn.data) return yarn.error ? <Page title="Yarn Am"><Problem error={yarn.error} /></Page> : <Loading />
  const s = yarn.data
  return (
    <Page title="Yarn Am" aside={<Flame count={current} />}>
      <section className="rise rounded-3xl bg-linear-to-br from-leaf to-[#12533a] p-6 text-white shadow-soft">
        <p className="flex items-center justify-between gap-2">
          <span className="eyebrow text-white/80">{s.from ? `From ${s.from} 💌` : 'Fill the blank'}</span>
          <span className="eyebrow rounded-full bg-white/15 px-2.5 py-1">{s.language}</span>
        </p>
        <p className="mt-3 font-display text-3xl leading-snug break-words">
          “{s.sentence.split('___').map((part, i) => (
            <span key={i}>
              {i > 0 && (
                <span className="mx-1 inline-block min-w-20 border-b-4 border-marigold text-center text-marigold">
                  {s.answer ?? <span className="sr-only">blank</span>}&nbsp;
                </span>
              )}
              {part}
            </span>
          ))}”
        </p>
      </section>
      {s.status === 'playing' ? <Play key={s.id} yarn={s} /> : <Result key={s.id} yarn={s} score={score.data} />}
      <Link to="/word/send" className="btn-plain">💌 Set one for your person</Link>
    </Page>
  )
}

function useRound() {
  const client = useQueryClient()
  return (next: Yarn) => {
    client.setQueryData(['yarn'], next)
    client.invalidateQueries({ queryKey: ['score'] })
    client.invalidateQueries({ queryKey: ['peek'] })
  }
}

function Play({ yarn }: { yarn: Yarn }) {
  const client = useQueryClient()
  const show = useRound()
  const [typed, setTyped] = useState('')
  const [misses, setMisses] = useState(0) // bumps to replay the shake
  const submit = useMutation({
    mutationFn: () => guessYarn(yarn.id, typed),
    onSuccess: (next) => {
      setTyped('')
      setMisses((n) => n + 1)
      show(next)
    },
    onError: () => client.invalidateQueries({ queryKey: ['yarn'] }),
  })
  const giveUp = useMutation({ mutationFn: () => giveUpYarn(yarn.id), onSuccess: show })
  const left = 4 - yarn.guesses.length
  const clues = [
    ['Meaning', yarn.hint],
    ['Starts with', yarn.firstLetter],
    ['Ends with', yarn.lastLetter],
  ]

  return (
    <>
      <form className="card rise flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit.mutate() }}>
        {/* One real input, drawn as letter boxes, so the phone keyboard just works. */}
        <label key={misses} className={`relative flex justify-center gap-1 ${misses ? 'shake' : ''}`}>
          <span className="sr-only">Your guess, {yarn.length} letters</span>
          {Array.from({ length: yarn.length }, (_, i) => (
            <span key={i} aria-hidden="true"
              className={`flex aspect-[4/5] max-w-12 min-w-0 flex-1 items-center justify-center rounded-xl border-2 font-display text-2xl font-bold ${
                typed[i] ? 'pop border-ink/60 bg-white' : 'border-ink/15 bg-cream'} ${i === typed.length ? 'border-plum! ring-4 ring-plum/15' : ''}`}>
              {typed[i]}
            </span>
          ))}
          <input className="absolute inset-0 w-full cursor-text text-base opacity-0" autoFocus autoComplete="off"
            autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="go" value={typed}
            onChange={(e) => setTyped(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, yarn.length))} />
        </label>
        <button className="btn" disabled={submit.isPending || typed.length !== yarn.length}>Yarn am</button>
        <p className="flex items-center justify-center gap-1.5 text-sm font-bold text-muted" aria-live="polite">
          {Array.from({ length: 4 }, (_, i) => (
            <span key={i} aria-hidden="true" className={`size-2.5 rounded-full ${i < left ? 'bg-leaf' : 'bg-ink/15'}`} />
          ))}
          <span className="ml-1">{left} {left === 1 ? 'try' : 'tries'} left</span>
        </p>
        <Problem error={submit.error} />
      </form>

      <ul className="flex flex-col gap-2" aria-label="Clues">
        {clues.map(([label, value]) => (
          <li key={label} className={`flex items-center gap-3 rounded-2xl px-4 py-3 ${value ? 'rise bg-marigold/20' : 'border border-dashed border-ink/15 text-muted'}`}>
            {!value && <Icon name="lock" className="size-4" />}
            <span className="eyebrow">{label}</span>
            <span className="ml-auto text-right font-bold break-words">{value ?? 'after a miss'}</span>
          </li>
        ))}
      </ul>
      {yarn.guesses.length > 0 && (
        <p className="text-center text-sm font-bold text-muted">
          Not it: <span className="line-through">{yarn.guesses.join(', ')}</span>
        </p>
      )}
      <button type="button" className="self-center p-2 font-bold text-muted underline" disabled={giveUp.isPending}
        onClick={() => giveUp.mutate()}>
        I give up, show me
      </button>
      <Problem error={giveUp.error} />
    </>
  )
}

function Result({ yarn, score }: { yarn: Yarn; score?: Score }) {
  const show = useRound()
  const next = useMutation({ mutationFn: () => nextYarn(yarn.id), onSuccess: show })
  const [copied, setCopied] = useState(false)
  const won = yarn.status === 'won'
  const text = shareText(yarn, score?.current ?? 0)
  async function share() {
    if (navigator.share) await navigator.share({ text }).catch(() => {})
    else { await navigator.clipboard.writeText(text); setCopied(true) }
  }
  return (
    <>
      <section className="card rise flex flex-col gap-2 text-center" aria-live="polite">
        <p className={`eyebrow ${won ? 'text-leaf' : 'text-tomato'}`}>{won ? 'You get am! 🎉' : 'E pass you this time'}</p>
        <h2 className="text-4xl tracking-[0.12em] break-words">{yarn.answer}</h2>
        <p className="text-lg">{yarn.hint}</p>
        {score && <p className="text-sm font-bold text-muted">{score.solved} solved of {score.played} · best run {score.best}</p>}
      </section>
      {yarn.from && (won ? (
        <section className="rise rounded-3xl border-2 border-dashed border-tomato/50 bg-[#fff1ea] p-6 text-center shadow-soft">
          <p className="eyebrow text-tomato">💌 {yarn.from} left you a note</p>
          <p className="mt-3 font-display text-2xl leading-snug break-words whitespace-pre-wrap">{yarn.note}</p>
        </section>
      ) : (
        <p className="card rise text-center font-bold text-muted">🔒 {yarn.from}’s note stays sealed. Beg them 😄</p>
      ))}
      <div className="flex flex-col gap-2">
        <button className="btn bg-tomato" disabled={next.isPending} onClick={() => next.mutate()}>
          Next one <Icon name="next" />
        </button>
        <Link to="/" className="btn-plain">I don do for now</Link>
        <Problem error={next.error} />
        <button className="btn" onClick={share}><Icon name="share" />{copied ? 'Copied!' : 'Share result'}</button>
        <a className="btn bg-leaf" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(text)}`}>
          Send on WhatsApp
        </a>
      </div>
    </>
  )
}
