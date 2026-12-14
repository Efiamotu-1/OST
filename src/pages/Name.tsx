import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Problem } from '../components/ui'
import { supabase, unwrap } from '../lib/supabase'

/** No email, password or sign-in: just a nickname for this browser. */
export function Name() {
  const [name, setName] = useState('')
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: () => unwrap(supabase.rpc('register', { p_name: name.trim() })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['me'] }),
  })
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-5 py-8">
      <div className="rise text-center">
        <div aria-hidden="true" className="mb-6 flex justify-center gap-2">
          {[['W', 'bg-leaf -rotate-6'], ['E', 'bg-marigold rotate-3'], ['D', 'bg-tomato -rotate-2'], ['Y', 'bg-plum rotate-6']].map(([l, c]) => (
            <span key={l} className={`flex size-13 items-center justify-center rounded-2xl font-display text-3xl font-bold text-white shadow-soft ${c}`}>{l}</span>
          ))}
        </div>
        <h1 className="text-5xl leading-[1.05]">Our Small Thing</h1>
        <p className="mt-3 text-lg font-semibold text-muted">Two small games, every day.</p>
      </div>
      <form className="card rise flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate() }}>
        <label htmlFor="name" className="font-display text-xl font-bold">Wetin make we call you?</label>
        <input id="name" className="field" placeholder="Your name or nickname" maxLength={30} required
          value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" disabled={save.isPending}>Start playing</button>
        <Problem error={save.error} />
      </form>
    </main>
  )
}
