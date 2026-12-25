import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import { explain } from './errors'
import { Login } from './Login'
import { LinkStep, NameStep } from './Onboarding'
import { Poster } from './Poster'
import { useAction } from './useAction'

export function App() {
  if (!api.configured)
    return (
      <Poster>
        <h1>Almost ready</h1>
        <p>Copy .env.example to .env.local, add your Supabase URL and publishable key, then restart.</p>
      </Poster>
    )
  return <Session />
}

function Session() {
  const [user, setUser] = useState<api.User | null>()
  useEffect(() => api.onUser(setUser), [])
  return (
    <Poster>
      {user === undefined ? <p className="soft">Loading…</p> : user ? <SignedIn key={user.id} userId={user.id} suggestedName={user.suggestedName} /> : <Login />}
    </Poster>
  )
}

function SignedIn({ userId, suggestedName }: { userId: string; suggestedName: string }) {
  const [account, setAccount] = useState<api.Account | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [skipped, setSkipped] = useState(false)
  const refresh = useCallback(async () => setAccount(await api.getAccount(userId)), [userId])
  const load = useCallback(() => {
    setError(null)
    refresh().catch((e) => setError(explain(e)))
  }, [refresh])
  useEffect(load, [load])

  if (error)
    return (
      <section>
        <h1>We couldn't load your account</h1>
        <p className="error" role="alert">{error}</p>
        <button className="main" onClick={load}>Try again</button>
        <SignOut />
      </section>
    )
  if (!account) return <p className="soft">Loading…</p>
  if (!account.name) return <NameStep userId={userId} suggestedName={suggestedName} refresh={refresh} />
  if (!account.partner && !skipped) return <LinkStep refresh={refresh} skip={() => setSkipped(true)} />
  // Placeholder until the Today, Goals, Progress and Dashboard screens are built.
  return (
    <section>
      <h1>{account.partner ? `You and ${account.partner.name ?? 'your partner'} are linked` : `Welcome, ${account.name}`}</h1>
      <p className="soft">Your tasks and goals are coming here next.</p>
      {!account.partner && <button className="main" onClick={() => setSkipped(false)}>Link up with your partner</button>}
      <SignOut />
    </section>
  )
}

function SignOut() {
  const { busy, error, run } = useAction()
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="quiet" disabled={busy} onClick={() => run(api.signOut)}>Log out</button>
    </>
  )
}
