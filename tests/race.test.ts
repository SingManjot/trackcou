import { describe, expect, it } from 'vitest'
import { daysOf, hit, pastWeeks, score, streak, wins } from '../src/race'
import { addDays, type Task, type TodayData } from '../src/tasks'

const NOW = '2026-12-24' // a Thursday
const BOTH: [string, string] = ['me', 'mia']
let next = 0
const task = (ownerId: string, more: Partial<Task> = {}): Task =>
  ({ id: `t${++next}`, ownerId, title: 'x', isPrivate: false, isOnce: false, startsOn: '2026-12-01', endsOn: null, schedules: [], ...more })
const make = (tasks: Task[], done: [Task, string[]][], rest: string[] = []): TodayData =>
  ({ tasks, done: new Set(done.flatMap(([t, days]) => days.map((d) => `${t.id} ${d}`))), rest: new Set(rest) })
const range = (from: string, to: string) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out }

describe('the weekly score', () => {
  const week = daysOf('2026-12-21')
  it('counts shared tasks up to today, and today in full', () => {
    const a = task('me'), secret = task('me', { isPrivate: true }), b = task('mia')
    const data = make([a, secret, b], [[a, ['2026-12-21', '2026-12-22', '2026-12-23']], [secret, week], [b, ['2026-12-21']]])
    expect([score(data, ['me'], week, NOW), score(data, ['mia'], week, NOW), score(data, BOTH, week, NOW)]).toEqual([75, 25, 50])
  })
  it('leaves rest days out, and has no score with nothing planned', () => {
    const a = task('me')
    expect(score(make([a], [[a, ['2026-12-21']]], ['me 2026-12-22', 'me 2026-12-23', `me ${NOW}`]), ['me'], week, NOW)).toBe(100)
    expect(score(make([a], []), ['mia'], week, NOW)).toBeNull()
  })
  it('counts a deleted routine up to the day it ended', () => {
    const a = task('me', { endsOn: '2026-12-23' })
    expect(score(make([a], [[a, ['2026-12-21']]]), ['me'], week, NOW)).toBe(50)
  })
})

it('needs 70% for a good day', () => {
  const ts = Array.from({ length: 10 }, () => task('me'))
  const data = (n: number) => make(ts, ts.slice(0, n).map((t) => [t, [NOW]]))
  expect([hit(data(7), 'me', NOW, NOW), hit(data(6), 'me', NOW, NOW), hit(data(7), 'mia', NOW, NOW)]).toEqual([true, false, null])
})

describe('the streak', () => {
  const a = task('me'), b = task('mia', { startsOn: '2026-12-15' })
  const solo = range('2026-12-01', '2026-12-23')
  it('needs both of you, is not broken by today, and starts when you both have tasks', () => {
    const data = make([a, b], [[a, solo], [b, range('2026-12-15', '2026-12-23')]])
    expect(streak(data, BOTH, NOW, '2026-10-01')).toEqual({ days: 9, longer: false })
  })
  it('stops at a miss but passes over a rest day', () => {
    const days = range('2026-12-15', '2026-12-23')
    expect(streak(make([a, b], [[a, solo], [b, days.filter((d) => d !== '2026-12-20')]]), BOTH, NOW, '2026-10-01').days).toBe(3)
    expect(streak(make([a, b], [[a, solo], [b, days.filter((d) => d !== '2026-12-20')]], ['mia 2026-12-20']), BOTH, NOW, '2026-10-01').days).toBe(9)
  })
  it('asks for older data only while it is still going', () => {
    const data = make([a, b], [[a, solo], [b, range('2026-12-15', '2026-12-23')]])
    expect(streak(data, BOTH, NOW, '2026-12-20')).toEqual({ days: 4, longer: true })
    expect(streak(make([a, b], []), BOTH, NOW, '2026-12-20')).toEqual({ days: 0, longer: false })
    expect(streak(make([a], [[a, solo]]), BOTH, NOW, '2026-12-20')).toEqual({ days: 0, longer: false })
  })
})

it('lists finished weeks from the first you both scored, and counts wins', () => {
  const a = task('me', { startsOn: '2026-11-01' }), b = task('mia', { startsOn: '2026-12-02' })
  const data = make([a, b], [[a, daysOf('2026-12-07')], [b, [...daysOf('2026-11-30').slice(2), '2026-12-07']]], daysOf('2026-12-14').map((d) => `mia ${d}`))
  const weeks = pastWeeks(data, BOTH, NOW)
  expect(weeks).toEqual([
    { monday: '2026-11-30', scores: [0, 100] }, { monday: '2026-12-07', scores: [100, 14] }, { monday: '2026-12-14', scores: [0, null] }])
  expect(wins(weeks)).toEqual([1, 1])
  expect(pastWeeks(make([a], []), BOTH, NOW)).toEqual([])
})
