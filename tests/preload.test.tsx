// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import { today } from '../src/tasks'
import { createFakeApi, ME, MIA } from './fakeApi'

const box = vi.hoisted(() => ({ api: {} as Record<string, unknown> }))
vi.mock('../src/api', () => new Proxy({}, {
  get: (_, key: string) => key === 'then' ? undefined : key === 'configured' ? true : (...a: unknown[]) => (box.api[key] as (...a: unknown[]) => unknown)(...a),
  has: () => true,
  getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }),
}))

const user = userEvent.setup()
const now = today()
const go = (name: string) => user.click(screen.getByRole('link', { name }))
let fake: ReturnType<typeof createFakeApi>
/** The same fake, with functions that tests may swap. */
let server: { -readonly [K in keyof typeof fake.api]: (typeof fake.api)[K] }
/** While set, history and dashboard loads wait for it. */
let hold: Promise<void> | null
let release: () => void
let loads: { history: number; couple: number }

beforeEach(() => {
  localStorage.clear()
  location.hash = '#today'
  hold = null
  loads = { history: 0, couple: 0 }
  fake = createFakeApi()
  server = fake.api
  const { loadHistory, getCouple } = server
  server.loadHistory = async (id) => { loads.history++; await hold; return loadHistory(id) }
  server.getCouple = async () => { loads.couple++; await hold; return getCouple() }
  box.api = server as unknown as Record<string, unknown>
})
afterEach(cleanup)
const pause = () => { hold = new Promise((r) => { release = () => { hold = null; r() } }) }
const open = async () => {
  render(<App />)
  await screen.findByRole('button', { name: 'Add task' })
  await waitFor(() => expect(loads).toEqual({ history: 1, couple: 1 }))
  await act(async () => {})
}

it('shows both tabs at once, with no loading, then updates them quietly', async () => {
  const mine = fake.state.add(ME, 'Read', { startsOn: now })
  fake.state.add(MIA, 'Pilates', { startsOn: now })
  await open()
  pause()
  fake.state.store.done.add(`${mine.id} ${now}`) // changed elsewhere, and no signal arrived
  await go('Dashboard')
  expect(screen.queryByText('Loading…')).toBeNull()
  expect(screen.getByRole('heading', { name: "You're level this week" })).toBeTruthy()
  await go('Progress')
  expect(screen.queryByText('Loading…')).toBeNull()
  await user.selectOptions(screen.getByRole('combobox'), 'Read')
  expect(screen.getByText('In a row now').nextElementSibling?.textContent).toBe('0')
  await act(async () => release())
  await waitFor(() => expect(screen.getByText('In a row now').nextElementSibling?.textContent).toBe('1'))
  expect(screen.getByRole<HTMLSelectElement>('combobox').selectedOptions[0]!.text).toBe('Read')
  await go('Dashboard')
  expect(screen.getByRole('heading', { name: "You're winning this week" })).toBeTruthy()
})

it('has your own tick ready on the other tabs before you open them', async () => {
  fake.state.add(ME, 'Read', { startsOn: now })
  fake.state.add(MIA, 'Pilates', { startsOn: now })
  await open()
  await user.click(screen.getByRole('button', { name: 'Read' }))
  await waitFor(() => expect(loads).toEqual({ history: 2, couple: 2 }), { timeout: 3000 })
  await act(async () => {})
  pause()
  await go('Dashboard')
  expect(screen.getByRole('heading', { name: "You're winning this week" })).toBeTruthy()
})

it('keeps showing what it had when a check fails, and clears the message once one works', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await open()
  const { loadHistory } = server
  fake.state.add(ME, 'Read')
  server.loadHistory = async () => { throw new Error('down') }
  await go('Progress')
  expect((await screen.findByRole('alert')).textContent).toMatch(/went wrong/)
  expect(screen.getByText(/Add a repeating task/)).toBeTruthy()
  server.loadHistory = loadHistory
  await go('Today')
  await go('Progress')
  expect(await screen.findByRole('combobox')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('forgets the dashboard as soon as you are no longer linked', async () => {
  await open()
  await go('Dashboard')
  localStorage.setItem('trackcou-skip-link', ME)
  await go('Settings')
  await user.click(screen.getByRole('button', { name: 'Unlink' }))
  await user.click(screen.getAllByRole('button', { name: 'Unlink' }).at(-1)!)
  await screen.findByText("You're not linked with anyone.")
  const before = loads.couple
  await go('Dashboard')
  expect(screen.getByRole('heading', { name: 'Better together' })).toBeTruthy()
  expect(loads.couple).toBe(before)
})
