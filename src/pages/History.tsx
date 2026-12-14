import { useQuery } from '@tanstack/react-query'
import { Reveal } from '../components/Reveal'
import { Loading, Page, Problem } from '../components/ui'
import { getAnswers, getDays, getGist, getVerdicts } from '../lib/api'

export function History({ userId }: { userId: string }) {
  const gist = useQuery({ queryKey: ['gist'], queryFn: getGist })
  const past = useQuery({
    queryKey: ['gist', 'history'],
    queryFn: async () => {
      const [days, answers, verdicts] = await Promise.all([getDays(), getAnswers(), getVerdicts()])
      return { days, answers, verdicts }
    },
  })
  const error = gist.error ?? past.error
  if (error) return <Page title="Past days" back="/gist"><Problem error={error} /></Page>
  if (!gist.data || !past.data) return <Loading />
  const { days, answers, verdicts } = past.data
  const earlier = days.filter((d) => d.day < gist.data.day)

  return (
    <Page title="Past days" back="/gist">
      {!earlier.length && <p className="card rise py-10 text-center font-bold text-muted">Nothing yet. Come back tomorrow.</p>}
      {earlier.map(({ day, question }) => {
        const mine = answers.find((a) => a.day === day && a.user_id === userId)
        const theirs = answers.find((a) => a.day === day && a.user_id !== userId)
        return (
          <details key={day} className="card rise">
            <summary className="cursor-pointer">
              <span className="eyebrow text-tomato">{day}{!(mine && theirs) && ' · missed'}</span>
              <span className="block font-display text-lg font-bold">{question}</span>
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              {mine && theirs ? (
                <Reveal pairId={gist.data.pairId!} day={day} userId={userId} name={gist.data.partnerName!}
                  mine={mine} theirs={theirs} verdicts={verdicts.filter((v) => v.day === day)} />
              ) : mine ? (
                <p><b>You said:</b> {mine.self_answer}<br /><b>Your guess:</b> {mine.guess}</p>
              ) : (
                <p>You miss this one.</p>
              )}
            </div>
          </details>
        )
      })}
    </Page>
  )
}
