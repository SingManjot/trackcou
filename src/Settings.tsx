import { useState } from 'react'
import * as api from './api'
import { exportData, saveFile } from './exportData'
import { FormDialog } from './FormDialog'
import { today } from './tasks'
import { useAction } from './useAction'

export function Settings({ userId, account, refresh, linkUp, unlinked, signOut }: {
  userId: string
  account: api.Account
  refresh: () => Promise<void>
  linkUp: () => void
  unlinked: () => void
  signOut: () => void
}) {
  const [asking, setAsking] = useState<'unlink' | 'delete' | null>(null)
  const partnerName = account.partner?.name ?? 'your partner'
  const download = useAction()
  return (
    <>
      <div className="field"><div className="wide"><h1>Settings</h1></div></div>
      <main className="wide settings">
        <NameForm userId={userId} name={account.name ?? ''} refresh={refresh} />
        <section className="other">
          <h2>Partner</h2>
          {account.partner ? (
            <>
              <p className="soft">You're linked with <b>{partnerName}</b>. You see each other's shared tasks and goals.</p>
              <button onClick={() => setAsking('unlink')}>Unlink</button>
            </>
          ) : (
            <>
              <p className="soft">You're not linked with anyone.</p>
              <button onClick={linkUp}>Link up with your partner</button>
            </>
          )}
        </section>
        <section className="other">
          <h2>Your data</h2>
          <p className="soft">Download a copy of all your tasks, ticks, rest days and goals, including private ones.</p>
          <button disabled={download.busy} onClick={() => void download.run(async () => {
            const { data, goals } = await api.loadEverything(userId)
            await saveFile(`trackcou-${today()}.json`, JSON.stringify(exportData(userId, account.name, data, goals), null, 2))
          })}>{download.busy ? 'Preparing…' : 'Download my data'}</button>
          {download.error && <p className="error" role="alert">{download.error}</p>}
        </section>
        <section className="other">
          <h2>Account</h2>
          <button onClick={signOut}>Log out</button>
          <button className="quiet danger" onClick={() => setAsking('delete')}>Delete my account</button>
        </section>
      </main>
      {asking === 'unlink' && <Unlink name={partnerName} close={() => setAsking(null)} done={async () => { unlinked(); await refresh(); setAsking(null) }} />}
      {asking === 'delete' && <DeleteAccount partnerName={account.partner && partnerName} close={() => setAsking(null)} />}
    </>
  )
}

function NameForm({ userId, name, refresh }: { userId: string; name: string; refresh: () => Promise<void> }) {
  const [text, setText] = useState(name)
  const [saved, setSaved] = useState(false)
  const { busy, error, run } = useAction()
  return (
    <form onSubmit={(e) => {
      e.preventDefault()
      if (!text.trim()) return
      void run(async () => {
        await api.saveName(userId, text.trim())
        await refresh()
        setSaved(true)
      })
    }}>
      <label>
        Your name
        <input name="name" autoComplete="given-name" required maxLength={40} value={text} onChange={(e) => { setText(e.target.value); setSaved(false) }} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="save">
        <button className="main" disabled={busy || !text.trim() || text.trim() === name}>{busy ? 'Saving…' : 'Save name'}</button>
        <p className="soft" role="status">{saved && 'Saved'}</p>
      </div>
    </form>
  )
}

function Unlink({ name, close, done }: { name: string; close: () => void; done: () => Promise<void> }) {
  const { busy, error, run } = useAction()
  return (
    <FormDialog title={`Unlink from ${name}?`} action="Unlink" problem={error} busy={busy} close={close}
      submit={() => void run(async () => { await api.leaveCouple(); await done() })}>
      <p>You'll both stop seeing each other's tasks, goals and dashboard straight away. You each keep your own data, and you can link up again later with a new code.</p>
    </FormDialog>
  )
}

const WORD = 'delete'

function DeleteAccount({ partnerName, close }: { partnerName: string | null; close: () => void }) {
  const [typed, setTyped] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  return (
    <FormDialog title="Delete your account?" action="Delete for good" problem={problem ?? error} busy={busy} close={close}
      submit={() => {
        if (typed.trim().toLowerCase() !== WORD) return setProblem(`Type ${WORD} to confirm.`)
        setProblem(null)
        void run(async () => {
          await api.deleteAccount()
          await api.signOut()
        })
      }}>
      <p>This erases your name, tasks, history and goals. It can't be undone, so download your data first if you might want it.{partnerName && ` ${partnerName[0]!.toUpperCase()}${partnerName.slice(1)} will be unlinked but keeps their own data.`}</p>
      <label>
        Type "{WORD}" to confirm
        <input name="confirm" autoComplete="off" autoCapitalize="none" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </label>
    </FormDialog>
  )
}
