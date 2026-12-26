// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import { addDays, format, today, toDate } from '../src/tasks'
import { createFakeApi, ME, MIA } from './fakeApi'

const box = vi.hoisted(() => ({ api: {} as Record<string, unknown> }))
vi.mock('../src/api', () => new Proxy({}, {
  get: (_, key: string) => key === 'then' ? undefined : key === 'configured' ? true : (...a: unknown[]) => (box.api[key] as (...a: unknown[]) => unknown)(...a),
  has: () => true,
  getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }),
}))

const user = userEvent.setup()
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const pressed = (name: string | RegExp) => button(name).getAttribute('aria-pressed') === 'true'
const count = () => document.querySelector('.big')?.textContent
const now = today()
let fake: ReturnType<typeof createFakeApi>

beforeEach(() => {
  localStorage.clear()
  location.hash = ''
  fake = createFakeApi()
  box.api = fake.api as unknown as Record<string, unknown>
})
afterEach(cleanup)
const open = async () => {
  render(<App />)
  await screen.findByRole('button', { name: 'Add task' })
}

it('ticks and unticks, keeping the order of quick taps', async () => {
  const t = fake.state.add(ME, 'Read')
  await open()
  expect(count()).toBe('0/1')
  await user.tripleClick(button('Read'))
  expect(count()).toBe('1/1')
  await waitFor(() => expect(fake.state.store.done.has(`${t.id} ${now}`)).toBe(true))
  await user.click(button('Read'))
  await waitFor(() => expect(fake.state.store.done.size).toBe(0))
  expect(count()).toBe('0/1')
})

it('puts a tick back and says why when it cannot be saved', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  fake.state.add(ME, 'Read')
  await open()
  fake.state.failNext = new Error('down')
  await user.click(button('Read'))
  expect((await screen.findByRole('alert')).textContent).toMatch(/went wrong/)
  expect(pressed('Read')).toBe(false)
})

it('fixes a missed tick on an earlier day without touching today', async () => {
  const t = fake.state.add(ME, 'Read')
  await open()
  const past = addDays(now, -2)
  await user.click(button(new RegExp(`^${format(past, { weekday: 'long', day: 'numeric', month: 'long' })}`)))
  await user.click(button('Read'))
  await waitFor(() => expect([...fake.state.store.done]).toEqual([`${t.id} ${past}`]))
})

it('adds a routine for certain days, checking the form first', async () => {
  await open()
  await user.click(button('Add task'))
  await user.click(button('Save'))
  expect(screen.getByRole('alert').textContent).toBe('Give it a name.')
  await user.type(screen.getByLabelText('Name'), 'Gym')
  await user.click(screen.getByLabelText('Certain days'))
  await user.click(button('Save'))
  expect(screen.getByRole('alert').textContent).toBe('Pick at least one day.')
  const day = toDate(now).getDay()
  await user.click(screen.getByLabelText(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day]!))
  await user.click(button('Save'))
  expect(await screen.findByRole('button', { name: /^Gym/ })).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(fake.state.store.tasks[0]).toMatchObject({ title: 'Gym', isOnce: false, schedules: [{ days: [day] }] })
})

it('edits a routine without offering to make it a one-off, and deletes on a second tap', async () => {
  fake.state.add(ME, 'Read')
  await open()
  await user.click(button('Edit Read'))
  expect(screen.queryByLabelText('Just once')).toBeNull()
  await user.type(screen.getByLabelText('Name'), ' more')
  await user.click(button('Save'))
  await user.click(await screen.findByRole('button', { name: 'Edit Read more' }))
  await user.click(button('Delete'))
  expect(fake.state.store.tasks).toHaveLength(1)
  await user.click(button('Tap again to delete'))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Read more' })).toBeNull())
})

it('marks and cancels a rest day', async () => {
  fake.state.add(ME, 'Read')
  await open()
  await user.click(button('Make this a rest day'))
  await waitFor(() => expect([...fake.state.store.rest]).toEqual([`${ME} ${now}`]))
  await user.click(button('Cancel rest day'))
  await waitFor(() => expect(fake.state.store.rest.size).toBe(0))
})

it("shows a partner's tasks with nothing to press", async () => {
  const t = fake.state.add(MIA, 'Pilates')
  fake.state.store.done.add(`${t.id} ${now}`)
  await open()
  expect(screen.queryByText('Pilates')).toBeNull()
  await user.click(button('Mia'))
  expect(screen.getByRole('heading', { name: 'Mia today' })).toBeTruthy()
  expect(screen.getByText(/View only/)).toBeTruthy()
  expect(within(screen.getByRole('main')).queryAllByRole('button')).toEqual([])
  expect(within(screen.getByRole('main')).getByText('done')).toBeTruthy()
})

it('shows a change by the partner, and their leaving, without a refresh', async () => {
  await open()
  await user.click(button('Mia'))
  fake.state.add(MIA, 'Surprise walk')
  act(() => fake.state.nudge())
  expect(await screen.findByText('Surprise walk')).toBeTruthy()
  fake.state.account = { name: 'Alex', partner: null }
  localStorage.setItem('trackcou-skip-link', ME)
  act(() => fake.state.nudge())
  expect(await screen.findByRole('button', { name: 'Invite my partner' })).toBeTruthy()
})

it('catches up when the live connection opens', async () => {
  await open()
  fake.state.add(ME, 'From my laptop')
  act(() => fake.state.connect(true))
  expect(await screen.findByRole('button', { name: 'From my laptop' })).toBeTruthy()
})
