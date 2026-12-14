import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { Reveal } from '../components/Reveal'
import { Icon, Loading, Page, Problem } from '../components/ui'
import { createPair, getAnswers, getGist, getVerdicts, joinPair, submitGist, type GistToday } from '../lib/api'

export function Gist({ userId }: { userId: string }) {
  const gist = useQuery({ queryKey: ['gist'], queryFn: getGist, refetchInterval: 15_000 })
  if (!gist.data) return gist.error ? <Page title="Our Gist"><Problem error={gist.error} /></Page> : <Loading />
  return (
    <Page title="Our Gist">
      {gist.data.partnerName
        ? <Today key={gist.data.day} gist={gist.data} userId={userId} />
        : <Pairing gist={gist.data} />}
    </Page>
  )
}

function Pairing({ gist }: { gist: GistToday }) {
  const client = useQueryClient()
  const [code, setCode] = useState('')
  const refresh = () => client.invalidateQueries({ queryKey: ['gist'] })
  const create = useMutation({ mutationFn: createPair, onSuccess: refresh })
  const join = useMutation({ mutationFn: () => joinPair(code), onSuccess: refresh })

  return (
    <>
      <section className="card rise flex flex-col gap-3 text-center">
        <h2 className="text-2xl">Invite your person</h2>
        {gist.inviteCode ? (
          <>
            <p className="text-muted">Send them this code. This page go update when they join.</p>
            <p aria-label={`Invite code ${gist.inviteCode}`} className="flex justify-center gap-1.5">
              {[...gist.inviteCode].map((c, i) => (
                <span key={i} aria-hidden="true" className="flex h-14 w-11 items-center justify-center rounded-xl border-2 border-dashed border-plum/40 bg-plum/5 font-display text-3xl font-bold">{c}</span>
              ))}
            </p>
            <a className="btn bg-leaf" target="_blank" rel="noreferrer"
              href={`https://wa.me/?text=${encodeURIComponent(`Join me on Our Small Thing 💌 ${location.origin} Code: ${gist.inviteCode}`)}`}>
              Send on WhatsApp
            </a>
          </>
        ) : (
          <>
            <p className="text-muted">Make a code and send it to them.</p>
            <button className="btn" onClick={() => create.mutate()} disabled={create.isPending}>Get my invite code</button>
          </>
        )}
        <Problem error={create.error} />
      </section>
      <p className="eyebrow text-center text-muted">or</p>
      <form className="card rise flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); join.mutate() }}>
        <label htmlFor="code" className="text-center font-display text-2xl font-bold">Got a code?</label>
        <input id="code" className="field text-center text-2xl font-extrabold uppercase tracking-[0.35em]" maxLength={6} required
          autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn-plain" disabled={join.isPending}>Join</button>
        <Problem error={join.error} />
      </form>
    </>
  )
}

function Status({ who, done }: { who: string; done: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-extrabold ${done ? 'bg-leaf/12 text-leaf' : 'bg-ink/5 text-muted'}`}>
      {done ? <Icon name="check" className="size-4" /> : <span className="size-2 rounded-full bg-current" />}
      <span className="max-w-28 truncate">{who}</span>
      <span className="whitespace-nowrap">{done ? 'locked in' : 'never answer'}</span>
    </span>
  )
}

function Today({ gist, userId }: { gist: GistToday; userId: string }) {
  const client = useQueryClient()
  const [self, setSelf] = useState('')
  const [guess, setGuess] = useState('')
  const answers = useQuery({
    queryKey: ['gist', 'answers', gist.day], queryFn: () => getAnswers(gist.day), refetchInterval: 15_000,
  })
  const verdicts = useQuery({
    queryKey: ['gist', 'verdicts', gist.day], queryFn: () => getVerdicts(gist.day), refetchInterval: 15_000,
  })
  const submit = useMutation({
    mutationFn: () => submitGist(gist.day, self, guess),
    onSettled: () => client.invalidateQueries({ queryKey: ['gist'] }),
  })

  if (!answers.data) return answers.error ? <Problem error={answers.error} /> : <Loading />
  const mine = answers.data.find((a) => a.user_id === userId)
  const theirs = answers.data.find((a) => a.user_id !== userId)
  const name = gist.partnerName!

  return (
    <>
      <section className="rise relative overflow-hidden rounded-3xl bg-linear-to-br from-tomato to-plum p-6 text-white shadow-soft">
        <span aria-hidden="true" className="absolute -right-4 -bottom-16 font-display text-[11rem] leading-none text-white/10">?</span>
        <p className="eyebrow text-white/80">Today’s question</p>
        <h2 className="relative mt-2 text-3xl leading-tight">{gist.question}</h2>
      </section>

      <div className="flex flex-wrap justify-center gap-2">
        <Status who="You" done={!!mine} />
        <Status who={name} done={!!gist.partnerSubmitted} />
      </div>

      {!mine ? (
        <form className="card rise flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (self.trim() && guess.trim()) submit.mutate() }}>
          {gist.partnerSubmitted && <p className="rounded-2xl bg-marigold/25 px-4 py-2 text-center font-bold">{name} don answer. Your turn 👀</p>}
          <Answer id="self" label="Your own answer" value={self} onChange={setSelf} />
          <Answer id="guess" label={`What you think ${name} go say`} value={guess} onChange={setGuess} />
          <button className="btn" disabled={submit.isPending || !self.trim() || !guess.trim()}>
            <Icon name="lock" />Lock it in
          </button>
          <p className="text-center text-sm text-muted">Check am well: you no fit change am after.</p>
          <Problem error={submit.error} />
        </form>
      ) : !theirs ? (
        <section className="card rise flex flex-col gap-4 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-plum/10 text-plum">
            <Icon name="lock" className="size-7" />
          </span>
          <p className="font-display text-2xl font-bold">Waiting for {name}…</p>
          <dl className="flex flex-col gap-2 text-left">
            {[['Your answer', mine.self_answer], ['Your guess', mine.guess]].map(([label, text]) => (
              <div key={label} className="rounded-2xl bg-cream px-4 py-3">
                <dt className="eyebrow text-muted">{label}</dt>
                <dd className="font-bold break-words">{text}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : (
        <Reveal pairId={gist.pairId!} day={gist.day} userId={userId} name={name}
          mine={mine} theirs={theirs} verdicts={verdicts.data ?? []} />
      )}
      <Link to="/gist/history" className="btn-plain">Past days</Link>
    </>
  )
}

function Answer({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-extrabold">{label}</label>
      <textarea id={id} rows={2} maxLength={280} required className="field resize-none"
        value={value} onChange={(e) => onChange(e.target.value)} />
      <p aria-hidden="true" className="text-right text-xs font-bold text-muted">{value.length}/280</p>
    </div>
  )
}
