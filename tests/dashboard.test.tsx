// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import { addDays, format, today } from '../src/tasks'
import { createFakeApi, ME, MIA } from './fakeApi'

const box = vi.hoisted(() => ({ api: {} as Record<string, unknown> }))
vi.mock('../src/api', () => new Proxy({}, {
  get: (_, key: string) => key === 'then' ? undefined : key === 'configured' ? true : (...a: unknown[]) => (box.api[key] as (...a: unknown[]) => unknown)(...a),
  has: () => true,
  getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }),
}))

const user = userEvent.setup()
const now = today()
let fake: ReturnType<typeof createFakeApi>
beforeEach(() => {
  localStorage.clear()
  location.hash = '#dashboard'
  fake = createFakeApi()
  box.api = fake.api as unknown as Record<string, unknown>
})
afterEach(cleanup)
const tick = (id: string, from: number, to = 0) => { for (let n = to; n <= from; n++) fake.state.store.done.add(`${id} ${addDays(now, -n)}`) }

it('shows who leads, and follows a partner catching up', async () => {
  const start = { startsOn: now }
  const mine = fake.state.add(ME, 'Read', start), hers = fake.state.add(MIA, 'Pilates', start)
  tick(mine.id, 0)
  render(<App />)
  expect(await screen.findByRole('heading', { name: "You're winning this week" })).toBeTruthy()
  expect(screen.getByRole('button', { name: `${format(now, { weekday: 'long' })}: Alex 100%, Mia 0%` })).toBeTruthy()
  expect(screen.getByRole('img', { name: '50% together, target 80%' })).toBeTruthy()
  tick(hers.id, 0)
  act(() => fake.state.nudge())
  expect(await screen.findByRole('heading', { name: "You're level this week" })).toBeTruthy()
  expect(screen.getByText(/On track/)).toBeTruthy()
  expect(screen.getByRole('heading', { name: '1 day strong together' })).toBeTruthy()
})

it('never lets a private task move the score', async () => {
  tick(fake.state.add(ME, 'Secret', { isPrivate: true }).id, 20)
  fake.state.add(MIA, 'Pilates')
  fake.state.addGoal(ME, 'Hidden goal', { isPrivate: true })
  render(<App />)
  expect(await screen.findByRole('heading', { name: "You're level this week" })).toBeTruthy()
  expect(screen.queryByText(/Secret|Hidden goal/)).toBeNull()
})

it('draws past weeks once there are two, and reads one out', async () => {
  tick(fake.state.add(ME, 'Read').id, 30)
  fake.state.add(MIA, 'Pilates')
  render(<App />)
  expect(await screen.findByRole('heading', { name: /^You won \d of the last \d weeks$/ })).toBeTruthy()
  const weeks = screen.getAllByRole('button', { name: /^Week of/ })
  await user.click(weeks[0]!)
  expect(weeks[0]!.getAttribute('aria-pressed')).toBe('true')
  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(weeks.length + 1)
})

it('changes the shared reward, and puts it back if that fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<App />)
  const change = async (to: string) => {
    await user.click(await screen.findByRole('button', { name: 'Change reward' }))
    const input = screen.getByLabelText(/What do you get/)
    await user.clear(input)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert').textContent).toMatch(/Give your reward/)
    await user.type(input, to)
    await user.click(screen.getByRole('button', { name: 'Save' }))
  }
  await change('Sushi')
  await waitFor(() => expect(fake.state.couple.reward).toBe('Sushi'))
  fake.state.failNext = new Error('down')
  await change('Pizza')
  expect((await screen.findByRole('alert')).textContent).toMatch(/went wrong/)
  expect(screen.getByRole('heading', { name: 'Sushi' })).toBeTruthy()
})

it('offers to link up when you are on your own', async () => {
  fake.state.account = { name: 'Alex', partner: null }
  localStorage.setItem('trackcou-skip-link', ME)
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Link up with your partner' }))
  expect(await screen.findByRole('button', { name: 'Invite my partner' })).toBeTruthy()
})
