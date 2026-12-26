import { useState } from 'react'
import { LoadProblem, ViewOnly, type ScreenProps } from './Home'
import { TaskForm } from './TaskForm'
import { addDays, format, repeatDays, repeatLabel, share, tasksOn, toDate, type Task } from './tasks'
import { Tick } from './Tick'
import { PAST_DAYS, type useToday } from './useToday'

export function Today({ now, person, mine, partnerName, userId, partnerId, state, linkUp, seePartner }: ScreenProps & {
  userId: string
  partnerId: string | null
  state: ReturnType<typeof useToday>
  linkUp: () => void
  seePartner: () => void
}) {
  const { data, error } = state
  const [picked, setPicked] = useState<string | null>(null) // null follows today
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  const day = picked && picked >= addDays(now, -PAST_DAYS) && picked <= now ? picked : now
  const isToday = day === now
  const weekday = format(day, { weekday: 'long' })

  const due = data ? tasksOn(data, person, day) : []
  const isDone = (t: Task) => data!.done.has(`${t.id} ${day}`)
  const resting = data?.rest.has(`${person} ${day}`) ?? false
  const groups: [string, Task[]][] = [
    ['Routines', due.filter((t) => !t.isOnce)],
    [isToday ? 'Just today' : 'Just this day', due.filter((t) => t.isOnce)],
  ]

  return (
    <>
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
        <LoadProblem state={state} />
        {!mine && <ViewOnly name={partnerName!} />}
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
                      <Tick title={t.title} notes={[...(t.isPrivate ? ['Private'] : []), ...(!t.isOnce && repeatDays(t) ? [repeatLabel(t)] : [])]} done={isDone(t)}
                        toggle={mine ? () => state.setDone(t.id, day, !isDone(t)) : undefined} />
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
            {mine && partnerId && (
              <section className="other p1">
                <div className="split">
                  <h3>{partnerName} today{data.rest.has(`${partnerId} ${now}`) && ', resting'}</h3>
                  <button onClick={() => { seePartner(); setPicked(null); scrollTo(0, 0) }}>See tasks</button>
                </div>
                <div className="bar" role="img" aria-label={`${Math.round(share(data, partnerId, now) * 100)}% done`}>
                  <i style={{ width: `${share(data, partnerId, now) * 100}%` }} />
                </div>
              </section>
            )}
            {!partnerId && (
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
    </>
  )
}
