import { useEffect, useRef, useState, type ReactNode } from 'react'

/** The pop-up used to add or edit something. Deleting takes a second tap. */
export function FormDialog({ title, problem, busy, submit, close, remove, children }: {
  title: string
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
        <button className="main" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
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
