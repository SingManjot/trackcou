import { useEffect, useState } from 'react'
import * as api from './api'
import { useAction } from './useAction'

const PENDING = 'trackcou-login'
const CODE_LIFE = 60 * 60_000
const RESEND_WAIT = 60_000

type Pending = { email: string; sentAt: number }

// Phones often reload the app while you are in your mail app, so remember that
// a code is on its way.
function readPending(): Pending | null {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING) ?? 'null') as Pending | null
    return p && Date.now() - p.sentAt < CODE_LIFE ? p : null
  } catch {
    return null
  }
}
function writePending(p: Pending | null) {
  try {
    if (p) localStorage.setItem(PENDING, JSON.stringify(p))
    else localStorage.removeItem(PENDING)
  } catch {
    // Storage can be blocked. Login still works without it.
  }
}

export function Login() {
  const [pending, setPending] = useState(readPending)
  const [email, setEmail] = useState(pending?.email ?? '')
  const update = (p: Pending | null) => {
    writePending(p)
    setPending(p)
  }
  const send = async (to: string) => {
    await api.sendCode(to)
    update({ email: to, sentAt: Date.now() })
  }
  return pending
    ? <CodeStep pending={pending} resend={() => send(pending.email)} back={() => update(null)} done={() => writePending(null)} />
    : <EmailStep email={email} setEmail={setEmail} send={send} />
}

function EmailStep({ email, setEmail, send }: { email: string; setEmail: (v: string) => void; send: (to: string) => Promise<void> }) {
  const { busy, error, run } = useAction()
  return (
    <form onSubmit={(e) => { e.preventDefault(); void run(() => send(email.trim())) }}>
      <h1>Your days, side by side</h1>
      <p className="soft">Track your routines and goals together. Enter your email to log in or join.</p>
      <label>
        Email
        <input type="email" name="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="main" disabled={busy}>{busy ? 'Sending…' : 'Email me a code'}</button>
    </form>
  )
}

function CodeStep({ pending, resend, back, done }: { pending: Pending; resend: () => Promise<void>; back: () => void; done: () => void }) {
  const [code, setCode] = useState('')
  const { busy, error, run } = useAction()
  const [now, setNow] = useState(Date.now)
  const wait = Math.max(0, Math.ceil((pending.sentAt + RESEND_WAIT - now) / 1000))
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <form onSubmit={(e) => {
      e.preventDefault()
      void run(async () => {
        await api.verifyCode(pending.email, code)
        done()
      })
    }}>
      <h1>Check your email</h1>
      <p className="soft">We sent a code to <b>{pending.email}</b>. If you can't see it, look in spam.</p>
      <label>
        Code
        <input className="code" name="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,10}"
          title="The digits from the email" autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="main" disabled={busy}>{busy ? 'Checking…' : 'Log in'}</button>
      <div className="row">
        <button type="button" className="quiet" onClick={back}>Change email</button>
        <button type="button" className="quiet" disabled={busy || wait > 0} onClick={() => run(resend)}>
          {wait > 0 ? `New code in ${wait}s` : 'Send a new code'}
        </button>
      </div>
    </form>
  )
}
