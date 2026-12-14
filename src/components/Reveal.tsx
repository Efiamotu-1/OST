import { useMutation, useQueryClient } from '@tanstack/react-query'
import { setVerdict, type Answer, type Verdict } from '../lib/api'
import { Icon, Problem } from './ui'

function Bubble({ label, text, right }: { label: string; text: string; right?: boolean }) {
  return (
    <div className={`max-w-[85%] rounded-3xl px-4 py-3 ${right ? 'self-end rounded-br-md bg-plum/10' : 'self-start rounded-bl-md bg-cream'}`}>
      <p className="eyebrow text-muted">{label}</p>
      <p className="text-lg font-bold break-words">{text}</p>
    </div>
  )
}

export function Reveal({ pairId, day, userId, name, mine, theirs, verdicts }: {
  pairId: string; day: string; userId: string; name: string
  mine: Answer; theirs: Answer; verdicts: Verdict[]
}) {
  const client = useQueryClient()
  const mark = useMutation({
    mutationFn: (correct: boolean) => setVerdict(pairId, day, userId, correct),
    onSuccess: () => client.invalidateQueries({ queryKey: ['gist'] }),
  })
  // Each person's verdict is about their partner's guess about them.
  const myVerdict = verdicts.find((v) => v.marker_id === userId)?.correct
  const theirVerdict = verdicts.find((v) => v.marker_id !== userId)?.correct

  return (
    <>
      <section className="card rise flex flex-col gap-3">
        <h3 className="text-xl">About you</h3>
        <Bubble right label="You said" text={mine.self_answer} />
        <Bubble label={`${name} guessed`} text={theirs.guess} />
        <p className="text-center font-extrabold">{name} get am?</p>
        <div className="flex gap-2">
          {[true, false].map((ok) => (
            <button key={String(ok)} aria-pressed={myVerdict === ok} disabled={mark.isPending}
              aria-label={ok ? 'Correct ✓' : 'Nope ✗'}
              className={`btn-plain flex-1 ${myVerdict === ok ? (ok ? 'border-leaf bg-leaf text-white' : 'border-stone bg-stone text-white') : ''}`}
              onClick={() => mark.mutate(ok)}>
              <Icon name={ok ? 'check' : 'cross'} />{ok ? 'Correct' : 'Nope'}
            </button>
          ))}
        </div>
        <Problem error={mark.error} />
      </section>
      <section className="card rise flex flex-col gap-3">
        <h3 className="text-xl">About {name}</h3>
        <Bubble label={`${name} said`} text={theirs.self_answer} />
        <Bubble right label="You guessed" text={mine.guess} />
        <p className={`rounded-2xl px-4 py-3 text-center font-extrabold ${theirVerdict ? 'bg-leaf/12 text-leaf' : 'bg-ink/5'}`}>
          {theirVerdict === undefined ? `${name} never mark am yet.` : theirVerdict ? 'You get am! 🎯' : 'You miss am 😅'}
        </p>
      </section>
    </>
  )
}
