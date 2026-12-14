import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { Loading, Page, Problem } from '../components/ui'
import { getMailbox, sendYarn, type Draft, type Mailbox } from '../lib/api'

export function Send() {
  const box = useQuery({ queryKey: ['mailbox'], queryFn: getMailbox, refetchInterval: 30_000 })
  if (!box.data) {
    return box.error ? <Page title="Send a yarn" back="/word"><Problem error={box.error} /></Page> : <Loading />
  }
  const { partnerName, last, notes } = box.data
  return (
    <Page title="Send a yarn" back="/word">
      {!partnerName ? (
        <section className="card rise flex flex-col gap-3 text-center">
          <p className="font-bold">Pair with your person first, then you can send them puzzles.</p>
          <Link to="/gist" className="btn">Pair up</Link>
        </section>
      ) : <Compose box={box.data} />}

      {last && (
        <section className="card rise">
          <p className="eyebrow text-muted">Your last one they played</p>
          <p className="mt-1 font-display text-2xl font-bold break-words">{last.word}</p>
          <p className="font-bold">
            {last.status === 'won' ? `Solved in ${last.guesses.length} 🎯`
              : last.status === 'lost' ? 'E pass them. Note still sealed.' : 'They dey try am now.'}
          </p>
          {last.guesses.length > 0 && <p className="text-sm text-muted">They tried: {last.guesses.join(', ')}</p>}
        </section>
      )}

      {notes.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-xl">Notes you’ve opened</h2>
          {notes.map((n) => (
            <article key={n.id} className="card rise">
              <p className="eyebrow text-tomato">{n.from} · {n.word} · {n.day}</p>
              <p className="mt-1 font-bold break-words whitespace-pre-wrap">{n.note}</p>
            </article>
          ))}
        </section>
      )}
    </Page>
  )
}

function Compose({ box }: { box: Mailbox }) {
  const client = useQueryClient()
  const empty: Draft = { language: 'pidgin', word: '', sentence: '', hint: '', note: '' }
  const [draft, setDraft] = useState(empty)
  const send = useMutation({
    mutationFn: () => sendYarn(draft),
    onSuccess: () => {
      setDraft((d) => ({ ...empty, language: d.language }))
      client.invalidateQueries({ queryKey: ['mailbox'] })
    },
  })
  const set = (key: keyof Draft) => (e: { target: { value: string } }) => {
    send.reset()
    setDraft((d) => ({ ...d, [key]: e.target.value }))
  }

  return (
    <form className="card rise flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); send.mutate() }}>
      {box.waiting > 0 && (
        <p className="rounded-2xl bg-marigold/25 px-4 py-2 text-center text-sm font-bold">
          {box.waiting} waiting for {box.partnerName}.
        </p>
      )}
      <fieldset>
        <legend className="mb-1.5 font-extrabold">Language</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['pidgin', 'english'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={draft.language === l}
              className={`btn-plain capitalize ${draft.language === l ? 'border-plum bg-plum text-white' : ''}`}
              onClick={() => setDraft((d) => ({ ...d, language: l }))}>
              {l}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label="The word" tip="One word, 3 to 12 letters.">
        <input className="field uppercase" required minLength={3} maxLength={12} pattern="[A-Za-z]+" autoCorrect="off"
          value={draft.word} onChange={set('word')} />
      </Field>
      <Field label="A sentence using it" tip="We blank the word out for them.">
        <textarea className="field resize-none" rows={2} required maxLength={200} value={draft.sentence} onChange={set('sentence')} />
      </Field>
      <Field label="Clue" tip="Shown after their first miss.">
        <input className="field" required maxLength={200} value={draft.hint} onChange={set('hint')} />
      </Field>
      <Field label="Your private note" tip="Opens only if they solve it.">
        <textarea className="field resize-none" rows={3} required maxLength={500} value={draft.note} onChange={set('note')} />
      </Field>
      <button className="btn" disabled={send.isPending}>{send.isSuccess ? 'Sent ✓ Add another' : `Send to ${box.partnerName}`}</button>
      <p className="text-center text-sm text-muted">They get these in order, ahead of the app’s own words.</p>
      <Problem error={send.error} />
    </form>
  )
}

function Field({ label, tip, children }: { label: string; tip: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="font-extrabold">{label}</span>
      <span className="mb-1.5 block text-sm text-muted">{tip}</span>
      {children}
    </label>
  )
}
