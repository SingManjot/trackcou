import { mondayOf } from './stats'
import { addDays, tasksOn, type TodayData } from './tasks'

/** Scores that both of you see. Private tasks never count, so your numbers always match. */

export const DAY_GOAL = 70 // percent of a day's tasks that keeps the streak going
export const WEEK_GOAL = 80 // percent of the week, together, that earns the reward

export const daysOf = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i))

/** Percentage of planned tasks done by these people, up to today. Null when nothing counted. */
export function score(data: TodayData, people: string[], days: string[], now: string): number | null {
  let done = 0, all = 0
  for (const day of days)
    for (const person of people) {
      if (day > now || data.rest.has(`${person} ${day}`)) continue
      for (const t of tasksOn(data, person, day)) {
        if (t.isPrivate) continue
        all++
        if (data.done.has(`${t.id} ${day}`)) done++
      }
    }
  return all ? Math.round((done / all) * 100) : null
}

/** Whether someone did enough that day. Null on rest days and days with nothing planned. */
export function hit(data: TodayData, person: string, day: string, now: string): boolean | null {
  const s = score(data, [person], [day], now)
  return s === null ? null : s >= DAY_GOAL
}

/** The day by which both of you had a first shared task, or null. */
function together(data: TodayData, people: string[]): string | null {
  const firsts = people.map((p) => data.tasks.filter((t) => t.ownerId === p && !t.isPrivate).map((t) => t.startsOn).sort()[0])
  return firsts.every((d) => d !== undefined) ? firsts.sort().at(-1)! : null
}

/**
 * Days in a row that everyone who had tasks did enough. Days that count for
 * nobody are skipped, and today cannot break it. longer means it was still
 * going on `since`, the first day of the data, so older days are needed.
 */
export function streak(data: TodayData, people: string[], now: string, since: string): { days: number; longer: boolean } {
  const start = together(data, people)
  let days = 0
  if (!start) return { days, longer: false }
  for (let day = now; day >= start; day = addDays(day, -1)) {
    if (day < since) return { days, longer: true }
    const hits = people.map((p) => hit(data, p, day, now)).filter((h) => h !== null)
    if (!hits.length) continue
    if (hits.every(Boolean)) days++
    else if (day !== now) break
  }
  return { days, longer: false }
}

export type Week = { monday: string; scores: [number | null, number | null] }

/** Finished weeks, oldest first, from the first in which you both had a score. */
export function pastWeeks(data: TodayData, people: [string, string], now: string, count = 8): Week[] {
  const weeks = Array.from({ length: count }, (_, i): Week => {
    const monday = addDays(mondayOf(now), -7 * (count - i))
    return { monday, scores: [score(data, [people[0]], daysOf(monday), now), score(data, [people[1]], daysOf(monday), now)] }
  })
  const first = weeks.findIndex((w) => w.scores.every((s) => s !== null))
  return first < 0 ? [] : weeks.slice(first)
}

/** Weeks won by each of you. A week one of you rested right through has no winner. */
export function wins(weeks: Week[]): [number, number] {
  const won = (i: 0 | 1) => weeks.filter(({ scores: s }) => s[i] !== null && s[1 - i] !== null && s[i]! > s[1 - i]!).length
  return [won(0), won(1)]
}
