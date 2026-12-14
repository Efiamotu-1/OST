import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Icon, Problem } from '../components/ui'
import { getGist, getName, getStreak, getWord } from '../lib/api'

export function Home({ userId }: { userId: string }) {
  const name = useQuery({ queryKey: ['name', userId], queryFn: () => getName(userId) })
  const word = useQuery({ queryKey: ['word'], queryFn: getWord })
  const streak = useQuery({ queryKey: ['streak'], queryFn: getStreak })
  const gist = useQuery({ queryKey: ['gist'], queryFn: getGist })

  const w = word.data
  const wordLine = !w ? '…'
    : w.status !== 'playing' ? 'Done for today'
    : w.guesses.length ? `${6 - w.guesses.length} tries left` : 'Today’s word dey wait'
  const g = gist.data
  const gistLine = !g ? '…'
    : !g.partnerName ? 'Pair with your person'
    : g.partnerSubmitted ? `${g.partnerName} don answer 👀`
    : 'Today’s question'
  const today = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos', weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date())

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-8 pb-10">
      <header className="rise px-1">
        <p className="eyebrow text-tomato">{today}</p>
        <h1 className="mt-1 text-4xl leading-tight break-words">How far, {name.data ?? 'friend'}?</h1>
      </header>

      <section aria-label="Your streak" className="card rise flex items-center gap-4 py-4">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-marigold/20 text-tomato">
          <Icon name="flame" className="size-7" />
        </span>
        <p className="flex-1">
          <span className="block font-display text-3xl font-bold leading-none">{streak.data?.current ?? 0}</span>
          <span className="text-sm font-bold text-muted">day streak</span>
        </p>
        <p className="border-l border-ink/10 pl-4 text-center">
          <span className="block font-display text-2xl font-bold leading-none">{streak.data?.best ?? 0}</span>
          <span className="text-sm font-bold text-muted">best</span>
        </p>
      </section>

      <Game to="/word" title="Pidgin Word" line={wordLine} tone="from-leaf to-[#12533a]" icon="grid"
        done={!!w && w.status !== 'playing'}>
        Guess the five letters in six tries.
      </Game>
      <Game to="/gist" title="Our Gist" line={gistLine} tone="from-tomato to-plum" icon="chat">
        One question. How well you know each other?
      </Game>
      <Problem error={word.error ?? gist.error} />
    </main>
  )
}

function Game({ to, title, line, tone, icon, done, children }: {
  to: '/word' | '/gist'; title: string; line: string; tone: string
  icon: 'grid' | 'chat'; done?: boolean; children: ReactNode
}) {
  return (
    <Link to={to} className={`rise relative block overflow-hidden rounded-3xl bg-linear-to-br p-5 text-white shadow-soft transition active:scale-[0.98] ${tone}`}>
      <span aria-hidden="true" className="absolute -top-10 -right-10 size-40 rounded-full border-[18px] border-white/10" />
      <span className="flex size-12 items-center justify-center rounded-2xl bg-white/15">
        <Icon name={icon} className="size-6" />
      </span>
      <h2 className="mt-4 text-3xl">{title}</h2>
      <p className="mt-1 text-white/85">{children}</p>
      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-extrabold text-ink">
          {done && <Icon name="check" className="size-4 text-leaf" />}{line}
        </span>
        <Icon name="next" />
      </div>
    </Link>
  )
}
