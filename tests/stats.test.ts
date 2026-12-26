import { describe, expect, it } from 'vitest'
import { allRows } from '../src/api'
import { daysFrom, monthly, monthStart, outcome, rate, runs, strongestDay, weekGrid, type History } from '../src/stats'
import type { Task } from '../src/tasks'

const NOW = '2026-12-26' // a Saturday
const task = (more: Partial<Task> = {}): Task =>
  ({ id: 't', ownerId: 'me', title: 'x', isPrivate: false, isOnce: false, startsOn: '2026-12-21', endsOn: null, schedules: [], ...more })
const history = (tasks: Task[], done: string[], rest: string[] = []): History =>
  ({ tasks, done: new Set(done.map((d) => (d.includes(' ') ? d : `t ${d}`))), rest: new Set(rest.map((d) => `me ${d}`)) })

describe('what happened on a day', () => {
  it('tells done, missed, still to do and not counted apart', () => {
    const t = task({ schedules: [{ from: '2026-12-21', days: [1, 2, 3, 6] }] }), h = history([t], ['2026-12-21'], ['2026-12-23'])
    const at = (d: string) => outcome(h, t, d, NOW)
    expect(['2026-12-14', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', NOW, '2026-12-28'].map(at)).toEqual([null, 'done', 'missed', null, null, 'waiting', null])
  })
})

describe('the share done', () => {
  const t = task(), week = daysFrom('2026-12-21', 7)
  it('leaves today out until it is ticked, and rest days always', () => {
    const done = ['2026-12-21', '2026-12-22', '2026-12-23']
    expect(rate(history([t], done), [t], week, NOW)).toBe(60) // 3 of 5
    expect(rate(history([t], [...done, NOW]), [t], week, NOW)).toBe(67) // 4 of 6
    expect(rate(history([t], done, ['2026-12-24', '2026-12-25']), [t], week, NOW)).toBe(100)
    expect(rate(history([t], []), [t], [NOW], NOW)).toBeNull()
  })
  it('adds up several routines', () => {
    const u = task({ id: 'u', startsOn: '2026-12-25' })
    expect(rate(history([t, u], ['2026-12-24', '2026-12-25', 'u 2026-12-25']), [t, u], ['2026-12-24', '2026-12-25'], NOW)).toBe(100)
  })
})

describe('runs', () => {
  it('skips unplanned and rest days, and is not broken by today', () => {
    const t = task({ startsOn: '2026-12-01', schedules: [{ from: '2026-12-01', days: [1, 3, 5] }] })
    // Planned: 2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25
    const done = ['2026-12-02', '2026-12-04', '2026-12-07', '2026-12-09', '2026-12-14', '2026-12-21', '2026-12-25']
    expect(runs(history([t], done, ['2026-12-23']), t, NOW)).toEqual({ current: 2, best: 4 })
    expect(runs(history([t], done, ['2026-12-23']), t, '2026-12-28')).toEqual({ current: 2, best: 4 })
    expect(runs(history([t], done, ['2026-12-23']), t, '2026-12-29')).toEqual({ current: 0, best: 4 })
  })
  it('starts at nothing', () => expect(runs(history([task()], []), task(), NOW)).toEqual({ current: 0, best: 0 }))
})

describe('months', () => {
  it('starts at the first month with history, across a new year', () => {
    const t = task({ startsOn: '2026-11-29' })
    expect(monthly(history([t], ['2026-11-29', '2027-01-01']), [t], '2027-01-02')).toEqual([
      { start: '2026-11-01', percent: 50 }, { start: '2026-12-01', percent: 0 }, { start: '2027-01-01', percent: 100 }])
    expect(monthly(history([task({ startsOn: NOW })], []), [task({ startsOn: NOW })], NOW)).toEqual([{ start: '2026-12-01', percent: null }])
  })
  it('steps back from the last day of a long month', () => {
    expect([monthStart('2026-12-31', 1), monthStart('2026-03-31', 1), monthStart('2026-01-31', 2)]).toEqual(['2026-11-01', '2026-02-01', '2025-11-01'])
  })
})

it('lays the grid out in whole weeks from Monday, ending this week', () => {
  const g = weekGrid(NOW, 12)
  expect([g.length, g[0], g.at(-7), g.at(-1)]).toEqual([84, '2026-10-05', '2026-12-21', '2026-12-27'])
  expect(weekGrid('2026-12-27', 1)[0]).toBe('2026-12-21')
})

it('names a strongest day only when one stands out', () => {
  const t = task({ startsOn: '2026-12-07', schedules: [{ from: '2026-12-07', days: [1, 3] }] })
  expect(strongestDay(history([t], ['2026-12-07', '2026-12-09', '2026-12-14', '2026-12-21', '2026-12-23']), t, NOW)).toBe(1)
  expect(strongestDay(history([t], []), t, NOW)).toBeNull()
  expect(strongestDay(history([t], ['2026-12-07']), t, '2026-12-09')).toBeNull()
})

it('reads long histories page by page', async () => {
  const all = Array.from({ length: 2300 }, (_, i) => i)
  expect(await allRows(async (a, b) => ({ data: all.slice(a, b + 1), error: null }))).toEqual(all)
  expect(await allRows(async (a, b) => ({ data: all.slice(0, 1000).slice(a, b + 1), error: null }))).toHaveLength(1000)
  await expect(allRows(async () => ({ data: null, error: new Error('down') }))).rejects.toThrow('down')
})
