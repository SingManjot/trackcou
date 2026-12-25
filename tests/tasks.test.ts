import { describe, expect, it } from 'vitest'
import { addDays, isDue, repeatLabel, share, type Task } from '../src/tasks'

const task = (more: Partial<Task> = {}): Task =>
  ({ id: 't', ownerId: 'me', title: 'x', isPrivate: false, isOnce: false, startsOn: '2026-12-01', endsOn: null, schedules: [], ...more })

describe('when a task is due', () => {
  it('starts and ends on time', () => {
    const t = task({ endsOn: '2026-12-10' })
    expect(['2026-11-30', '2026-12-01', '2026-12-09', '2026-12-10'].map((d) => isDue(t, d))).toEqual([false, true, true, false])
  })
  it('shows a one-off on its day only', () => {
    const t = task({ isOnce: true })
    expect([isDue(t, '2026-12-01'), isDue(t, '2026-12-02')]).toEqual([true, false])
  })
  it('uses the repeat days that applied at the time', () => {
    // 2026-12-07 is a Monday
    const t = task({ schedules: [{ from: '2026-12-01', days: [1] }, { from: '2026-12-14', days: [2] }, { from: '2026-12-21', days: null }] })
    expect(['2026-12-07', '2026-12-08', '2026-12-14', '2026-12-15', '2026-12-23'].map((d) => isDue(t, d))).toEqual([true, false, false, true, true])
    expect(repeatLabel(t)).toBe('Every day')
  })
  it('lists days from Monday', () => {
    expect(repeatLabel(task({ schedules: [{ from: '2026-12-01', days: [0, 1, 5] }] }))).toBe('Mon, Fri, Sun')
  })
})

it('moves across months, years and clock changes', () => {
  expect([addDays('2026-12-31', 1), addDays('2027-03-01', -1), addDays('2026-03-28', 2)]).toEqual(['2027-01-01', '2027-02-28', '2026-03-30'])
})
it('works out the share done, with nothing due counting as none', () => {
  const data = { tasks: [task(), task({ id: 'u' })], done: new Set(['t 2026-12-02']), rest: new Set<string>() }
  expect([share(data, 'me', '2026-12-02'), share(data, 'me', '2026-11-01'), share(data, 'mia', '2026-12-02')]).toEqual([0.5, 0, 0])
})
