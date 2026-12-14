import '@fontsource-variable/fraunces'
import '@fontsource-variable/nunito'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router'
import { createContext, StrictMode, useContext } from 'react'
import { createRoot } from 'react-dom/client'
import { Loading, Problem } from './components/ui'
import './index.css'
import { configured, supabase, unwrap } from './lib/supabase'
import { Gist } from './pages/Gist'
import { History } from './pages/History'
import { Home } from './pages/Home'
import { Name } from './pages/Name'
import { Send } from './pages/Send'
import { Word } from './pages/Word'

const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })
const User = createContext('')

// Every route sits behind this gate, so there is no separate /signin URL.
function Gate() {
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => unwrap(supabase.rpc('whoami')) as Promise<string | null>,
  })
  if (me.error) return <Problem error={me.error} />
  if (me.data === undefined) return <Loading />
  if (!me.data) return <Name />
  return <User value={me.data}><Outlet /></User>
}

const root = createRootRoute({ component: Gate })
const routeTree = root.addChildren([
  createRoute({ getParentRoute: () => root, path: '/', component: () => <Home userId={useContext(User)} /> }),
  createRoute({ getParentRoute: () => root, path: '/word', component: Word }),
  createRoute({ getParentRoute: () => root, path: '/word/send', component: Send }),
  createRoute({ getParentRoute: () => root, path: '/gist', component: () => <Gist userId={useContext(User)} /> }),
  createRoute({ getParentRoute: () => root, path: '/gist/history', component: () => <History userId={useContext(User)} /> }),
])
const router = createRouter({ routeTree, defaultNotFoundComponent: () => <Home userId={useContext(User)} /> })
declare module '@tanstack/react-router' {
  interface Register { router: typeof router }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {configured ? (
      <QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>
    ) : (
      <p className="card m-5">Add your Supabase URL and key to <code>.env</code> (see README), then restart.</p>
    )}
  </StrictMode>,
)
