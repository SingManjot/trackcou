// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import { addDays, today } from '../src/tasks'
import { createFakeApi, ME, MIA } from './fakeApi'

const box = vi.hoisted(() => ({ api: {} as Record<string, unknown> }))
vi.mock('../src/api', () => new Proxy({}, {
  get: (_, key: string) => key === 'then' ? undefined : key === 'configured' ? true : (...a: unknown[]) => (box.api[key] as (...a: unknown[]) => unknown)(...a),
  has: () => true,
  getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }),
}))

const user = userEvent.setup()
const now = today()
const picker = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Choose a routine' })
const choose = (name: string) => user.selectOptions(picker(), name)
const stat = (label: string) => screen.getByText(label).nextElementSibling?.textContent
let fake: ReturnType<typeof createFakeApi>

beforeEach(() => {
  localStorage.clear()
  location.hash = '#progress'
  fake = createFakeApi()
  box.api = fake.api as unknown as Record<string, unknown>
})
afterEach(cleanup)
const open = async () => {
  render(<App />)
  await screen.findByRole('combobox', { name: 'Choose a routine' })
}
const tick = (id: string, ...ago: number[]) => { for (const n of ago) fake.state.store.done.add(`${id} ${addDays(now, -n)}`) }

it('starts with all of your own routines, and switches between them', async () => {
  tick(fake.state.add(ME, 'Read').id, 1, 2, 3, 6, 7, 8, 9)
  tick(fake.state.add(ME, 'Gym', { isPrivate: true }).id, 1)
  fake.state.add(ME, 'Parcel', { isOnce: true, startsOn: now })
  fake.state.add(MIA, 'Pilates')
  await open()
  expect([...picker().options].map((o) => o.text)).toEqual(['All routines', 'Read', 'Gym'])
  expect(picker().value).toBe('all')
  const grid = screen.getByRole('img', { name: /^All routines/ })
  expect(grid.querySelectorAll('.waiting')).toHaveLength(1) // today is not missed yet
  await choose('Read')
  expect(screen.queryByRole('button', { name: 'Mia' })).toBeNull()
  expect([stat('In a row now'), stat('Best run')]).toEqual(['3', '4'])
  await choose('Gym')
  expect([stat('In a row now'), stat('Best run')]).toEqual(['1', '1'])
  await choose('All routines')
  await user.click(within(screen.getByRole('main')).getByRole('button', { name: /^Read/ }))
  expect(stat('Best run')).toBe('4')
  expect(picker().selectedOptions[0]!.text).toBe('Read')
})

it('follows a tick made on another device', async () => {
  const t = fake.state.add(ME, 'Read')
  await open()
  await choose('Read')
  expect(stat('In a row now')).toBe('0')
  tick(t.id, 0)
  act(() => fake.state.nudge())
  await vi.waitFor(() => expect(stat('In a row now')).toBe('1'))
})

it('says what to do before there are any routines', async () => {
  render(<App />)
  expect(await screen.findByText(/Add a repeating task/)).toBeTruthy()
})
