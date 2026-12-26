import { useEffect, useRef, useState, type ReactNode } from 'react'

/** The pop-up used to add, edit or confirm something. action replaces the Save label. Deleting takes a second tap. */
export function FormDialog({ title, action, problem, busy, submit, close, remove, children }: {
  title: string
  action?: string
  problem: string | null
  busy: boolean
  submit: () => void
  close: () => void
  remove?: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [sure, setSure] = useState(false)
  useEffect(() => {
    const d = dialog.current!
    if (!d.open) d.showModal()
  }, [])
  return (
    <dialog ref={dialog} aria-labelledby="form-title" onCancel={(e) => { e.preventDefault(); close() }}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
        <h2 id="form-title">{title}</h2>
        {children}
        {problem && <p className="error" role="alert">{problem}</p>}
        <button className="main" disabled={busy}>{busy ? (action ? 'One moment…' : 'Saving…') : action ?? 'Save'}</button>
        <div className="row">
          <button type="button" className="quiet" onClick={close}>Cancel</button>
          {remove && (
            <button type="button" className="quiet danger" disabled={busy} onClick={() => (sure ? remove() : setSure(true))}>
              {sure ? 'Tap again to delete' : 'Delete'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
