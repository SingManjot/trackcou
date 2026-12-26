import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import { explain } from './errors'
import { Login } from './Login'
import { LinkStep, NameStep } from './Onboarding'
import { Poster } from './Poster'
import { Home } from './Home'
import { useAction } from './useAction'
import { useLive } from './useLive'
import { useGoals } from './useGoals'
import { useToday } from './useToday'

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
  if (user) return <SignedIn key={user.id} userId={user.id} suggestedName={user.suggestedName} />
  return <Poster>{user === null ? <Login /> : <p className="soft">Loading…</p>}</Poster>
}

const SKIP = 'trackcou-skip-link'
const skippedBefore = (userId: string) => {
  try {
    return localStorage.getItem(SKIP) === userId
  } catch {
    return false
  }
}

function SignedIn({ userId, suggestedName }: { userId: string; suggestedName: string }) {
  const [account, setAccount] = useState<api.Account | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [skipped, setSkipped] = useState(() => skippedBefore(userId))
  const today = useToday()
  const goals = useGoals()
  const { busy, error: signOutError, run } = useAction()
  const signOut = () => void run(api.signOut)
  const refresh = useCallback(async () => setAccount(await api.getAccount(userId)), [userId])
  const load = useCallback(() => {
    setError(null)
    refresh().catch((e) => setError(explain(e)))
  }, [refresh])
  useEffect(load, [load])
  // Your partner may have joined, left or changed their name, as well as their tasks or goals.
  useLive(userId, () => {
    refresh().catch(() => {}) // Today shows its own error if we are offline
    void today.reload()
    void goals.reload()
  })
  const skip = () => {
    try {
      localStorage.setItem(SKIP, userId)
    } catch {
      // Then we simply ask again next time.
    }
    setSkipped(true)
  }

  if (account?.name && (account.partner || skipped))
    return <Home userId={userId} account={account} today={today} goals={goals} refresh={refresh} linkUp={() => setSkipped(false)} unlinked={skip} signOut={signOut} />
  return (
    <Poster>
      {account ? (
        account.name ? <LinkStep refresh={refresh} skip={skip} /> : <NameStep userId={userId} suggestedName={suggestedName} refresh={refresh} />
      ) : error ? (
        <section>
          <h1>We couldn't load your account</h1>
          <p className="error" role="alert">{signOutError ?? error}</p>
          <button className="main" onClick={load}>Try again</button>
          <button className="quiet" disabled={busy} onClick={signOut}>Log out</button>
        </section>
      ) : <p className="soft">Loading…</p>}
    </Poster>
  )
}
