import { useEffect, useState } from 'react'
import * as api from './api'
import { useAction } from './useAction'

type Refresh = () => Promise<void>

export function NameStep({ userId, suggestedName, refresh }: { userId: string; suggestedName: string; refresh: Refresh }) {
  const [name, setName] = useState(suggestedName)
  const { busy, error, run } = useAction()
  return (
    <form onSubmit={(e) => {
      e.preventDefault()
      if (!name.trim()) return
      void run(async () => {
        await api.saveName(userId, name.trim())
        await refresh()
      })
    }}>
      <h1>What should we call you?</h1>
      <p className="soft">Your partner sees this name.</p>
      <label>
        Name
        <input name="name" autoComplete="given-name" required maxLength={40} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="main" disabled={busy}>{busy ? 'Saving…' : 'Continue'}</button>
    </form>
  )
}

export function LinkStep({ refresh, skip }: { refresh: Refresh; skip: () => void }) {
  const [code, setCode] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const { busy, error, run } = useAction()
  if (code) return <InviteCode code={code} refresh={refresh} skip={skip} />
  if (joining) return <JoinForm refresh={refresh} back={() => setJoining(false)} />
  return (
    <section>
      <h1>Link up with your partner</h1>
      <p className="soft">One of you makes a code and the other enters it.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="main" disabled={busy} onClick={() => run(async () => setCode(await api.createInvite()))}>
        {busy ? 'Making a code…' : 'Invite my partner'}
      </button>
      <button onClick={() => setJoining(true)}>I have a code</button>
      <button className="quiet" onClick={skip}>Skip for now</button>
    </section>
  )
}

function InviteCode({ code, refresh, skip }: { code: string; refresh: Refresh; skip: () => void }) {
  const [copied, setCopied] = useState(false)
  const pretty = code.replace(/(.{4})(?=.)/g, '$1-')
  // Move on by itself once the partner has joined.
  useEffect(() => {
    const check = () => { if (!document.hidden) refresh().catch(() => {}) }
    const t = setInterval(check, 5000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', check)
    }
  }, [refresh])
  const share = async () => {
    const text = `Join me on Trackcou: ${location.origin}\nLog in, choose "I have a code" and enter ${pretty}`
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        setCopied(true)
      }
    } catch {
      // Closing the share sheet lands here. The code is still on screen.
    }
  }
  return (
    <section>
      <h1>Send this code to your partner</h1>
      <p className="invite">{pretty}</p>
      <p className="soft">They log in with their own Google account and enter it. It works once, for 24 hours. This page moves on when they join.</p>
      <button className="main" onClick={share}>{copied ? 'Copied' : 'Share the code'}</button>
      <button className="quiet" onClick={skip}>Continue without waiting</button>
    </section>
  )
}

function JoinForm({ refresh, back }: { refresh: Refresh; back: () => void }) {
  const [code, setCode] = useState('')
  const { busy, error, run } = useAction()
  return (
    <form onSubmit={(e) => {
      e.preventDefault()
      void run(async () => {
        await api.joinCouple(code)
        await refresh()
      })
    }}>
      <h1>Enter your partner's code</h1>
      <p className="soft">You'll see each other's shared tasks. Private ones stay hidden, and only you can change yours.</p>
      <label>
        Partner code
        <input className="code" name="partner-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} required maxLength={20}
          autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="main" disabled={busy}>{busy ? 'Linking…' : 'Link up'}</button>
      <button type="button" className="quiet" onClick={back}>Back</button>
    </form>
  )
}
