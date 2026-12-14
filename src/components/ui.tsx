import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { friendly } from '../lib/supabase'

const paths = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  flame: 'M12 3c1 3.500 5 5.500 5 10a5 5 0 01-10 0c0-2 1-3.500 2-4.500 0 2 1 2.500 2 2.500 0-3-1-5 1-8z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  chat: 'M4 5h16v11H9l-5 4z',
  delete: 'M8 6h12v12H8l-6-6zM11 9.500l5 5M16 9.500l-5 5',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  cross: 'M7 7l10 10M17 7L7 17',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7',
}

export function Icon({ name, className = 'size-5' }: { name: keyof typeof paths; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d={paths[name]} />
    </svg>
  )
}

export function Header({ title, back = '/', aside }: { title: string; back?: '/' | '/gist' | '/word'; aside?: ReactNode }) {
  return (
    <header className="grid grid-cols-[3.5rem_1fr_3.5rem] items-center">
      <Link to={back} aria-label="Go back"
        className="flex size-11 items-center justify-center rounded-full border border-ink/10 bg-white shadow-soft active:scale-95">
        <Icon name="back" />
      </Link>
      <h1 className="text-center text-2xl">{title}</h1>
      <div className="justify-self-end">{aside}</div>
    </header>
  )
}

export function Page({ title, back, aside, children }: {
  title: string; back?: '/' | '/gist' | '/word'; aside?: ReactNode; children: ReactNode
}) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-4 pb-10">
      <Header title={title} back={back} aside={aside} />
      {children}
    </main>
  )
}

export const Flame = ({ count }: { count: number }) => (
  <span aria-label={`${count} day streak`}
    className="inline-flex items-center gap-1 rounded-full bg-marigold/20 px-2.5 py-1.5 text-sm font-extrabold">
    <Icon name="flame" className="size-4 text-tomato" />{count}
  </span>
)

export const Loading = () => (
  <div role="status" className="flex min-h-[50dvh] flex-col items-center justify-center gap-3 font-bold text-muted">
    <div className="size-9 animate-spin rounded-full border-4 border-marigold/30 border-t-tomato" />
    Small small…
  </div>
)

export const Problem = ({ error }: { error: unknown }) =>
  error ? (
    <p role="alert" className="rise rounded-2xl bg-[#fde7b6] px-4 py-3 text-center font-bold">
      {friendly(error)}
    </p>
  ) : null
