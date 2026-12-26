// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import { periodKey, progress, type Goal, type GoalsData } from '../src/goals'
import { today } from '../src/tasks'
import { createFakeApi, ME, MIA } from './fakeApi'

const box = vi.hoisted(() => ({ api: {} as Record<string, unknown> }))
vi.mock('../src/api', () => new Proxy({}, {
  get: (_, key: string) => key === 'then' ? undefined : key === 'configured' ? true : (...a: unknown[]) => (box.api[key] as (...a: unknown[]) => unknown)(...a),
  has: () => true,
  getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }),
}))

const user = userEvent.setup()
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const month = today().slice(0, 7)
let fake: ReturnType<typeof createFakeApi>

beforeEach(() => {
  localStorage.clear()
  location.hash = '#goals'
  fake = createFakeApi()
  box.api = fake.api as unknown as Record<string, unknown>
})
afterEach(cleanup)
const open = async () => {
  render(<App />)
  await screen.findByRole('button', { name: 'Add goal for the long term' })
}

it('works out progress for each kind, month by month', () => {
  const goal = (more: Partial<Goal>): Goal => ({ id: 'g', ownerId: ME, title: 'x', period: 'monthly', kind: 'count', target: 4, isPrivate: false, steps: [], ...more })
  const data: GoalsData = { goals: [], counts: { 'g 2026-12': 1, 'g all': 9 }, stepsDone: new Set(['a 2026-12']) }
  const steps = [{ id: 'a', title: 'a' }, { id: 'b', title: 'b' }]
  expect(progress(data, goal({}), '2026-12-26')).toBe(0.25)
  expect(progress(data, goal({}), '2027-01-01')).toBe(0)
  expect(progress(data, goal({ period: 'long' }), '2027-01-01')).toBe(1)
  expect(progress(data, goal({ kind: 'steps', steps }), '2026-12-26')).toBe(0.5)
  expect(progress(data, goal({ kind: 'steps' }), '2026-12-26')).toBe(0)
  expect(periodKey({ period: 'long' }, '2026-12-26')).toBe('all')
})

it('moves between tabs through the address', async () => {
  await open()
  await user.click(screen.getByRole('link', { name: 'Today' }))
  expect(await screen.findByRole('button', { name: 'Add task' })).toBeTruthy()
  act(() => { location.hash = '#goals' })
  expect(await screen.findByRole('heading', { name: 'Your goals' })).toBeTruthy()
})

it('counts quick taps up and down, stopping at zero', async () => {
  const g = fake.state.addGoal(ME, 'Swim', { kind: 'count', target: 8 })
  await open()
  const less = button('One less for Swim') as HTMLButtonElement
  expect(less.disabled).toBe(true)
  await user.tripleClick(button('One more for Swim'))
  expect(screen.getByText('3/8')).toBeTruthy()
  await user.click(less)
  expect(screen.getByText('2/8')).toBeTruthy()
  await waitFor(() => expect(fake.state.goals.counts[`${g.id} ${month}`]).toBe(2))
})

it('ticks a goal for this month, and a step of a long-term goal for good', async () => {
  const budget = fake.state.addGoal(ME, 'Budget')
  const run = fake.state.addGoal(ME, 'Half marathon', { kind: 'steps', period: 'long', steps: ['Run 5 km', 'Race day'] })
  await open()
  await user.click(button('Budget'))
  await user.click(button('Run 5 km'))
  expect(screen.getByRole('img', { name: '50% done' })).toBeTruthy()
  await waitFor(() => expect([...fake.state.goals.stepsDone]).toEqual([`${run.steps[0]!.id} all`]))
  expect(fake.state.goals.counts).toEqual({ [`${budget.id} ${month}`]: 1 })
  await user.click(button('Budget'))
  await waitFor(() => expect(fake.state.goals.counts[`${budget.id} ${month}`]).toBe(0))
})

it('puts a count back and says why when it cannot be saved', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  fake.state.addGoal(ME, 'Swim', { kind: 'count', target: 8 })
  await open()
  fake.state.failNext = new Error('down')
  await user.click(button('One more for Swim'))
  expect((await screen.findByRole('alert')).textContent).toMatch(/went wrong/)
  expect(screen.getByText('0/8')).toBeTruthy()
})

it('adds a checklist, checking the form first', async () => {
  await open()
  await user.click(button('Add goal for the long term'))
  await user.type(screen.getByLabelText('Name'), 'Shop')
  await user.click(screen.getByLabelText('Count up'))
  await user.clear(screen.getByLabelText('Target number'))
  await user.type(screen.getByLabelText('Target number'), '2.5')
  await user.click(button('Save'))
  expect(screen.getByRole('alert').textContent).toMatch(/between 1 and 9999/)
  await user.click(screen.getByLabelText('Checklist'))
  await user.click(button('Save'))
  expect(screen.getByRole('alert').textContent).toBe('Add at least one step.')
  await user.type(screen.getByLabelText('Step 1'), 'Photos{Enter}')
  await user.type(screen.getByLabelText('Step 2'), 'Open')
  await user.click(button('Add a step'))
  await user.click(button('Save'))
  expect(await screen.findByRole('button', { name: 'Photos' })).toBeTruthy()
  expect(fake.state.goals.goals[0]).toMatchObject({ title: 'Shop', kind: 'steps', period: 'long', steps: [{ title: 'Photos' }, { title: 'Open' }] })
})

it('edits steps without losing ticks, and deletes on a second tap', async () => {
  const g = fake.state.addGoal(ME, 'Bike', { kind: 'steps', steps: ['Parts', 'Brakes'] })
  fake.state.goals.stepsDone.add(`${g.steps[1]!.id} ${month}`)
  await open()
  await user.click(button('Edit Bike'))
  expect(screen.queryByLabelText('Count up')).toBeNull()
  await user.click(button('Remove step 1'))
  await user.click(button('Save'))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Parts' })).toBeNull())
  expect(button('Brakes').getAttribute('aria-pressed')).toBe('true')
  await user.click(button('Edit Bike'))
  await user.click(button('Delete'))
  await user.click(button('Tap again to delete'))
  await waitFor(() => expect(screen.queryByText('Bike')).toBeNull())
})

it("shows a partner's goals with nothing to press, and updates them live", async () => {
  fake.state.addGoal(MIA, 'Photos')
  fake.state.addGoal(MIA, 'Books', { kind: 'count', target: 24, period: 'long' })
  fake.state.addGoal(MIA, 'Shop', { kind: 'steps', steps: ['Make 10 pieces'] })
  await open()
  expect(screen.queryByText('Photos')).toBeNull()
  await user.click(button('Mia'))
  expect(screen.getByRole('heading', { name: "Mia's goals" })).toBeTruthy()
  const main = within(screen.getByRole('main'))
  expect(main.getByText('0/24')).toBeTruthy()
  expect(main.queryAllByRole('button')).toEqual([])
  fake.state.addGoal(MIA, 'New one')
  act(() => fake.state.nudge())
  expect(await screen.findByText('New one')).toBeTruthy()
  expect(main.queryAllByRole('button')).toEqual([])
})
