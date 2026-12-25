import { useEffect, useRef, useState } from 'react'
import * as api from './api'
import { DAY_NAMES, format, repeatDays, today, WEEK, type Task } from './tasks'
import { useAction } from './useAction'

type Repeat = 'once' | 'every' | 'some'

export function TaskForm({ task, day, partnerName, close, saved }: {
  task: Task | null
  day: string
  partnerName: string | null
  close: () => void
  saved: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState(task?.title ?? '')
  const [repeat, setRepeat] = useState<Repeat>(task && !task.isOnce ? (repeatDays(task) ? 'some' : 'every') : 'once')
  const [days, setDays] = useState<number[]>((task && repeatDays(task)) ?? [])
  const [isPrivate, setPrivate] = useState(task?.isPrivate ?? false)
  const [problem, setProblem] = useState<string | null>(null)
  const [sure, setSure] = useState(false)
  const { busy, error, run } = useAction()
  useEffect(() => {
    const d = dialog.current!
    if (!d.open) d.showModal()
  }, [])

  // Past days are already scored, so a routine stays one and a past one-off stays put.
  const options: [Repeat, string][] = [
    ...(!task || task.isOnce ? [['once', 'Just once'] as [Repeat, string]] : []),
    ...(!task || !task.isOnce || task.startsOn >= today() ? [['every', 'Every day'], ['some', 'Certain days']] as [Repeat, string][] : []),
  ]
  const submit = () => {
    if (!title.trim()) return setProblem('Give it a name.')
    if (repeat === 'some' && !days.length) return setProblem('Pick at least one day.')
    setProblem(null)
    void run(async () => {
      await api.saveTask({
        id: task?.id ?? null, title: title.trim(), isPrivate, isOnce: repeat === 'once',
        days: repeat === 'some' && days.length < 7 ? [...days].sort() : null, day, today: today(),
      })
      saved()
    })
  }
  const shown = problem ?? error
  return (
    <dialog ref={dialog} aria-labelledby="form-title" onCancel={(e) => { e.preventDefault(); close() }}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
        <h2 id="form-title">{task ? 'Edit task' : 'Add task'}</h2>
        <label>
          Name
          <input name="title" maxLength={80} autoComplete="off" autoFocus={!task} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <fieldset>
          <legend>How often?</legend>
          <div className="seg">
            {options.map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="repeat" checked={repeat === value} onChange={() => setRepeat(value)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {repeat === 'once' && !task && day !== today() && <p className="soft">This adds it to {format(day, { weekday: 'long', day: 'numeric', month: 'long' })}.</p>}
        {repeat === 'some' && (
          <fieldset>
            <legend>Which days?</legend>
            <div className="seg week">
              {WEEK.map((d) => (
                <label key={d}>
                  <input type="checkbox" checked={days.includes(d)} onChange={(e) => setDays(e.target.checked ? [...days, d] : days.filter((x) => x !== d))} />
                  <span>{DAY_NAMES[d]}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="check">
          <input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} />
          Private: {partnerName ?? 'a partner'} can't see it, and it isn't scored
        </label>
        {shown && <p className="error" role="alert">{shown}</p>}
        <button className="main" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <div className="row">
          <button type="button" className="quiet" onClick={close}>Cancel</button>
          {task && (
            <button type="button" className="quiet danger" disabled={busy}
              onClick={() => (sure ? void run(async () => { await api.removeTask(task, today()); saved() }) : setSure(true))}>
              {sure ? 'Tap again to delete' : 'Delete'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
