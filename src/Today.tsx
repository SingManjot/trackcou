import { useEffect, useState } from 'react'
import type { Account } from './api'
import { TaskForm } from './TaskForm'
import { addDays, format, repeatDays, repeatLabel, share, tasksOn, today, toDate, type Task } from './tasks'
import { PAST_DAYS, type useToday } from './useToday'

export function Today({ userId, account, state, linkUp, signOut }: {
  userId: string
  account: Account
  state: ReturnType<typeof useToday>
  linkUp: () => void
  signOut: () => void
}) {
  const { data, error } = state
  const now = useCurrentDay(state.reload)
  const [picked, setPicked] = useState<string | null>(null) // null follows today
  const [viewing, setViewing] = useState<'me' | 'partner'>('me')
  const [editing, setEditing] = useState<Task | 'new' | null>(null)

  const partner = account.partner
  const mine = viewing === 'me' || !partner
  const person = mine ? userId : partner.id
  const partnerName = partner ? partner.name ?? 'Your partner' : null
  const day = picked && picked >= addDays(now, -PAST_DAYS) && picked <= now ? picked : now
  const isToday = day === now
  const weekday = format(day, { weekday: 'long' })
  const slot = mine ? 'p0' : 'p1'

  const due = data ? tasksOn(data, person, day) : []
  const isDone = (t: Task) => data!.done.has(`${t.id} ${day}`)
  const resting = data?.rest.has(`${person} ${day}`) ?? false
  const groups: [string, Task[]][] = [
    ['Routines', due.filter((t) => !t.isOnce)],
    [isToday ? 'Just today' : 'Just this day', due.filter((t) => t.isOnce)],
  ]

  return (
    <div className={`today ${slot}`}>
      <header className="wide top">
        {partner ? (
          <div className="who" role="group" aria-label="Whose day">
            <button className="p0" aria-pressed={mine} onClick={() => setViewing('me')}>{account.name}</button>
            <button className="p1" aria-pressed={!mine} onClick={() => setViewing('partner')}>{partnerName}</button>
          </div>
        ) : <p className="brand">Trackcou</p>}
        <button className="quiet" onClick={signOut}>Log out</button>
      </header>

      <div className="field">
        <div className="wide">
          <div className="split">
            <div>
              <h1>{mine ? (isToday ? 'Today' : weekday) : `${partnerName} ${isToday ? 'today' : `on ${weekday}`}`}</h1>
              <p>{format(day, { weekday: 'long', day: 'numeric', month: 'long' })}{resting && ', rest day'}</p>
            </div>
            {data && <p className="big">{due.filter(isDone).length}/{due.length}</p>}
          </div>
          <div className="days">
            {Array.from({ length: PAST_DAYS + 1 }, (_, i) => addDays(now, i - PAST_DAYS)).map((d) => {
              const rest = data?.rest.has(`${person} ${d}`)
              const part = data && !rest ? share(data, person, d) : 0
              return (
                <button key={d} aria-pressed={d === day} onClick={() => setPicked(d === now ? null : d)}
                  aria-label={`${format(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${rest ? 'rest day' : `${Math.round(part * 100)}% done`}`}>
                  {format(d, { weekday: 'short' })}
                  <b>{toDate(d).getDate()}</b>
                  <i><i style={{ width: `${part * 100}%` }} /></i>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <main className="wide">
        {error && (
          <p className="error notice" role="alert">
            {error} <button className="quiet" onClick={() => { state.clearError(); void state.reload() }}>Refresh</button>
          </p>
        )}
        {!mine && <p className="notice">View only. Only {partnerName} can change these.</p>}
        <div className="split">
          <h2>Tasks</h2>
          {mine && data && <button className="main" onClick={() => setEditing('new')}>Add task</button>}
        </div>
        {!data ? !error && <p className="soft">Loading…</p> : (
          <>
            {!due.length && <p className="soft">{mine ? (isToday ? 'Nothing planned yet. Add your first task.' : 'Nothing was planned for this day.') : `${partnerName} has no shared tasks for this day.`}</p>}
            {groups.map(([heading, tasks]) => tasks.length > 0 && (
              <section key={heading} aria-label={heading}>
                <h3>{heading}</h3>
                <ul>
                  {tasks.map((t) => (
                    <li key={t.id}>
                      <Row task={t} done={isDone(t)} toggle={mine ? () => state.setDone(t.id, day, !isDone(t)) : undefined} />
                      {mine && <button className="quiet" aria-label={`Edit ${t.title}`} onClick={() => setEditing(t)}>Edit</button>}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {mine && (
              <button className="rest" aria-pressed={resting} onClick={() => state.setRest(userId, day, !resting)}>
                {resting ? 'Cancel rest day' : 'Make this a rest day'}
              </button>
            )}
            {mine && partner && (
              <section className="other p1">
                <div className="split">
                  <h3>{partnerName} today{data.rest.has(`${partner.id} ${now}`) && ', resting'}</h3>
                  <button onClick={() => { setViewing('partner'); setPicked(null); scrollTo(0, 0) }}>See tasks</button>
                </div>
                <div className="bar" role="img" aria-label={`${Math.round(share(data, partner.id, now) * 100)}% done`}>
                  <i style={{ width: `${share(data, partner.id, now) * 100}%` }} />
                </div>
              </section>
            )}
            {!partner && (
              <section className="other">
                <h3>Better together</h3>
                <p className="soft">Link up to see each other's day.</p>
                <button onClick={linkUp}>Link up with your partner</button>
              </section>
            )}
          </>
        )}
      </main>
      {editing && (
        <TaskForm task={editing === 'new' ? null : editing} day={day} partnerName={partnerName}
          close={() => setEditing(null)} saved={() => { setEditing(null); void state.reload() }} />
      )}
    </div>
  )
}

/** Your own tasks are buttons. Your partner's are plain text. */
function Row({ task, done, toggle }: { task: Task; done: boolean; toggle?: () => void }) {
  const body = (
    <>
      <i><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" /></svg></i>
      <span>{task.title}{task.isPrivate && <small>Private</small>}{!task.isOnce && repeatDays(task) && <small>{repeatLabel(task)}</small>}</span>
    </>
  )
  return toggle
    ? <button className="tick" aria-pressed={done} onClick={toggle}>{body}</button>
    : <div className={done ? 'tick on' : 'tick'}>{body}<span className="hidden">{done ? 'done' : 'not done'}</span></div>
}

/** Today's date, noticing when midnight passes with the app open. */
function useCurrentDay(onNewDay: () => Promise<void>) {
  const [now, setNow] = useState(today)
  useEffect(() => {
    const check = () => {
      if (today() === now) return
      setNow(today())
      void onNewDay()
    }
    const t = setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', check)
    }
  }, [now, onNewDay])
  return now
}
