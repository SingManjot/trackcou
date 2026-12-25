/** Task rules and date helpers. Days are local calendar dates written YYYY-MM-DD. */

export type Task = {
  id: string
  ownerId: string
  title: string
  isPrivate: boolean
  isOnce: boolean
  startsOn: string
  endsOn: string | null
  /** Oldest first. Each entry applies from its date. Null days, or no entry, means every day. */
  schedules: { from: string; days: number[] | null }[]
}
/** done holds "taskId day" and rest holds "personId day". */
export type TodayData = { tasks: Task[]; done: Set<string>; rest: Set<string> }

export const WEEK = [1, 2, 3, 4, 5, 6, 0]
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const toKey = (d: Date) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
export const toDate = (key: string) => {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d)
}
export const today = () => toKey(new Date())
export const addDays = (key: string, n: number) => {
  const d = toDate(key)
  d.setDate(d.getDate() + n)
  return toKey(d)
}
export const format = (key: string, options: Intl.DateTimeFormatOptions) => toDate(key).toLocaleDateString('en-GB', options)

export function isDue(task: Task, day: string): boolean {
  if (task.isOnce) return task.startsOn === day
  if (day < task.startsOn || (task.endsOn && day >= task.endsOn)) return false
  const days = task.schedules.findLast((s) => s.from <= day)?.days
  return !days || days.includes(toDate(day).getDay())
}

export const repeatDays = (task: Task) => task.schedules.at(-1)?.days ?? null

export const repeatLabel = (task: Task) => {
  const days = repeatDays(task)
  return days ? WEEK.filter((d) => days.includes(d)).map((d) => DAY_NAMES[d]).join(', ') : 'Every day'
}

export const tasksOn = (data: TodayData, person: string, day: string) =>
  data.tasks.filter((t) => t.ownerId === person && isDue(t, day))

/** Share done, 0 to 1. Private tasks count only in your own view of your day. */
export function share(data: TodayData, person: string, day: string): number {
  const due = tasksOn(data, person, day)
  return due.length ? due.filter((t) => data.done.has(`${t.id} ${day}`)).length / due.length : 0
}
