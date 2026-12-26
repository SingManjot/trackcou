import { useCallback, useState } from 'react'
import * as api from './api'
import { LoadProblem } from './Home'
import { monthDays, monthly, monthStart, outcome, rate, runs, strongestDay, weekGrid, type History } from './stats'
import { DAY_NAMES, format, repeatLabel, type Task } from './tasks'
import { useSynced } from './useSynced'

const WEEKS = 12
const show = (percent: number | null) => (percent === null ? '–' : `${percent}%`)
const monthName = (day: string) => format(day, { month: 'long' })
const shortMonth = (day: string) => format(day, { month: 'short' })

/** Your own routines over time. changed is any value that is new whenever your data may have changed. */
export function Progress({ userId, now, changed }: { userId: string; now: string; changed: unknown }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new function makes useSynced load again
  const state = useSynced(useCallback(() => api.loadHistory(userId), [userId, changed]))
  const [picked, setPicked] = useState('all') // or the id of a routine
  const { data } = state
  const routines = data?.tasks ?? []
  const one = routines.find((t) => t.id === picked) ?? null
  const chosen = one ? [one] : routines

  return (
    <>
      <div className="field">
        <div className="wide">
          <h1>Your progress</h1>
          {data && routines.length > 0 && (
            <>
              <select aria-label="Choose a routine" value={one?.id ?? 'all'} onChange={(e) => setPicked(e.target.value)}>
                <option value="all">All routines</option>
                {routines.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
              <Grid data={data} one={one} routines={routines} now={now} />
            </>
          )}
        </div>
      </div>
      <main className="wide">
        <LoadProblem state={state} />
        {!data ? !state.error && <p className="soft">Loading…</p>
          : !routines.length ? <p className="soft">Add a repeating task on the Today tab and its history builds up here.</p> : (
            <>
              <Months data={data} tasks={chosen} now={now} />
              {one ? <Runs data={data} task={one} now={now} /> : <Compare data={data} routines={routines} now={now} pick={setPicked} />}
              <p className="soft">Only you see this page.</p>
            </>
          )}
      </main>
    </>
  )
}

function Grid({ data, one, routines, now }: { data: History; one: Task | null; routines: Task[]; now: string }) {
  const days = weekGrid(now, WEEKS)
  const mondays = days.filter((_, i) => i % 7 === 0)
  const cell = (day: string) => {
    const label = format(day, { weekday: 'short', day: 'numeric', month: 'short' })
    if (one) {
      const o = outcome(data, one, day, now)
      const text = o === 'waiting' ? 'not yet' : o ?? 'not planned'
      return <i key={day} className={o ?? 'off'} title={`${label}: ${text}`} />
    }
    const counted = routines.map((t) => outcome(data, t, day, now)).filter((o) => o !== null)
    if (!counted.length) return <i key={day} className="off" title={`${label}: nothing planned`} />
    const part = counted.filter((o) => o === 'done').length / counted.length
    return <i key={day} className={part ? 'done' : day === now ? 'waiting' : 'missed'} style={part ? { opacity: 0.25 + 0.75 * part ** 1.6 } : undefined} title={`${label}: ${Math.round(part * 100)}% done`} />
  }
  return (
    <>
      <div className="heat" role="img" aria-label={`${one?.title ?? 'All routines'}, last ${WEEKS} weeks: ${show(rate(data, one ? [one] : routines, days, now))} done`}>
        {days.map(cell)}
      </div>
      <div className="heat-months" aria-hidden="true">
        {mondays.map((d, i) => <span key={d}>{!i || d.slice(0, 7) !== mondays[i - 1]!.slice(0, 7) ? shortMonth(d) : ''}</span>)}
      </div>
      <p className="hint">{one ? `${repeatLabel(one)}. Solid is done, outlined is missed.` : 'Brighter means more done that day.'} Each column is a week, Monday at the top.</p>
    </>
  )
}

function Months({ data, tasks, now }: { data: History; tasks: Task[]; now: string }) {
  const months = monthly(data, tasks, now)
  const name = monthName(now)
  const current = months.at(-1)!.percent, before = months.at(-2)
  const gap = current === null || !before || before.percent === null ? null : current - before.percent
  return (
    <section>
      <h2>{gap === null ? `${name} is just getting started` : gap ? `${name} is ${gap > 0 ? 'up' : 'down'} on ${monthName(before!.start)}` : `${name} is level with ${monthName(before!.start)}`}</h2>
      <ul className="months">
        {months.map((m, i) => (
          <li key={m.start} className={i === months.length - 1 ? 'now' : undefined}>
            <b>{show(m.percent)}</b>
            <i style={{ height: `${m.percent ?? 0}%` }} />
            <span>{shortMonth(m.start)}</span>
          </li>
        ))}
      </ul>
      <p className="soft">The share of planned days you did it, with {name} counted up to today.</p>
    </section>
  )
}

function Runs({ data, task, now }: { data: History; task: Task; now: string }) {
  const { current, best } = runs(data, task, now)
  const top = strongestDay(data, task, now)
  const stats: [string, string | number][] = [['In a row now', current], ['Best run', best], ['Strongest day', top === null ? '–' : DAY_NAMES[top]!]]
  return (
    <section className="other">
      <dl className="stats">{stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <p className="soft">Runs count planned days. Rest days don't break them.</p>
    </section>
  )
}

function Compare({ data, routines, now, pick }: { data: History; routines: Task[]; now: string; pick: (id: string) => void }) {
  const last = monthStart(now, 1), current = monthStart(now)
  return (
    <section className="other">
      <h2>Each routine, {shortMonth(last)} to {shortMonth(current)}</h2>
      <ul className="compare">
        {routines.map((t) => {
          const a = rate(data, [t], monthDays(last), now), b = rate(data, [t], monthDays(current), now)
          const gap = a === null || b === null ? 0 : b - a
          return (
            <li key={t.id}>
              <button onClick={() => { pick(t.id); scrollTo(0, 0) }}>
                <span>{t.title}</span>
                <span className="soft">{show(a)}</span>
                <svg viewBox="0 0 20 20" role="img" aria-label={gap > 0 ? 'up to' : gap < 0 ? 'down to' : 'then'}>
                  <path d={gap > 0 ? 'M4 15L16 5M8 5h8v8' : gap < 0 ? 'M4 5l12 10M16 7v8H8' : 'M3 10h14M12 5l5 5-5 5'} />
                </svg>
                <b>{show(b)}</b>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
