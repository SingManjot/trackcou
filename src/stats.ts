import { addDays, isDue, toDate, toKey, type Task, type TodayData } from './tasks'

/** Your routines with every tick and rest day you have. Same shape as the Today data. */
export type History = TodayData
export type Outcome = 'done' | 'missed' | 'waiting' | null

/** What happened on a day. Null means it does not count: not planned, a rest day, or in the future. */
export function outcome(h: History, t: Task, day: string, now: string): Outcome {
  if (day > now || !isDue(t, day) || h.rest.has(`${t.ownerId} ${day}`)) return null
  if (h.done.has(`${t.id} ${day}`)) return 'done'
  return day === now ? 'waiting' : 'missed' // today is not missed until it is over
}

/** Percentage of planned days done, or null if none have counted yet. */
export function rate(h: History, tasks: Task[], days: string[], now: string): number | null {
  let done = 0, all = 0
  for (const day of days)
    for (const t of tasks) {
      const o = outcome(h, t, day, now)
      if (o === 'done') done++
      if (o === 'done' || o === 'missed') all++
    }
  return all ? Math.round((done / all) * 100) : null
}

export const daysFrom = (start: string, count: number) => Array.from({ length: count }, (_, i) => addDays(start, i))
export const mondayOf = (day: string) => addDays(day, -((toDate(day).getDay() + 6) % 7))
/** Whole weeks, Monday first, ending with this one. */
export const weekGrid = (now: string, weeks: number) => daysFrom(addDays(mondayOf(now), -7 * (weeks - 1)), 7 * weeks)

/** The first day of a month, some months before the given day. */
export const monthStart = (day: string, back = 0) => {
  const d = toDate(day)
  return toKey(new Date(d.getFullYear(), d.getMonth() - back, 1))
}
export const monthDays = (start: string) => daysFrom(start, 31).filter((d) => d.slice(0, 7) === start.slice(0, 7))

/** Up to `count` months ending with this one, starting from the first with any history. */
export function monthly(h: History, tasks: Task[], now: string, count = 6) {
  const all = Array.from({ length: count }, (_, i) => monthStart(now, count - 1 - i))
    .map((start) => ({ start, percent: rate(h, tasks, monthDays(start), now) }))
  const first = all.findIndex((m) => m.percent !== null)
  return first < 0 ? all.slice(-1) : all.slice(first)
}

/** Planned days in a row. Days that do not count neither add to a run nor break it. */
export function runs(h: History, t: Task, now: string) {
  let current = 0, best = 0
  for (let day = t.startsOn; day <= now; day = addDays(day, 1)) {
    const o = outcome(h, t, day, now)
    if (o === 'done') best = Math.max(best, ++current)
    else if (o === 'missed') current = 0
  }
  return { current, best }
}

/** The weekday (0 is Sunday) you keep to most, once at least two have counted twice and one stands out. */
export function strongestDay(h: History, t: Task, now: string): number | null {
  const week = Array.from({ length: 7 }, (_, day) => ({ day, done: 0, all: 0 }))
  for (let day = t.startsOn; day <= now; day = addDays(day, 1)) {
    const o = outcome(h, t, day, now), w = week[toDate(day).getDay()]!
    if (o === 'done') w.done++
    if (o === 'done' || o === 'missed') w.all++
  }
  const [top, next] = week.filter((w) => w.all >= 2).sort((a, b) => b.done / b.all - a.done / a.all)
  return top && next && top.done / top.all > next.done / next.all ? top.day : null
}
