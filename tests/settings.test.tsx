// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../src/App'
import { exportData } from '../src/exportData'
import { createFakeApi, ME, MIA } from './fakeApi'

const box = vi.hoisted(() => ({ api: {} as Record<string, unknown> }))
vi.mock('../src/api', () => new Proxy({}, {
  get: (_, key: string) => key === 'then' ? undefined : key === 'configured' ? true : (...a: unknown[]) => (box.api[key] as (...a: unknown[]) => unknown)(...a),
  has: () => true,
  getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }),
}))

const user = userEvent.setup()
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
let fake: ReturnType<typeof createFakeApi>
beforeEach(() => {
  localStorage.clear()
  location.hash = '#today'
  fake = createFakeApi()
  box.api = fake.api as unknown as Record<string, unknown>
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })
const open = async () => {
  render(<App />)
  await user.click(await screen.findByRole('link', { name: 'Settings' }))
  await screen.findByRole('heading', { name: 'Settings' })
}

it('changes your name', async () => {
  await open()
  expect(button('Save name').disabled).toBe(true)
  await user.clear(screen.getByLabelText('Your name'))
  await user.type(screen.getByLabelText('Your name'), ' Al ')
  await user.click(button('Save name'))
  expect(await screen.findByText('Saved')).toBeTruthy()
  await user.click(screen.getByRole('link', { name: 'Today' }))
  expect(await screen.findByRole('button', { name: 'Al' })).toBeTruthy()
})

it('unlinks only after confirming, and stays in the app', async () => {
  await open()
  await user.click(button('Unlink'))
  await user.click(button('Cancel'))
  expect(fake.state.account.partner).toBeTruthy()
  await user.click(button('Unlink'))
  await user.click(screen.getAllByRole('button', { name: 'Unlink' }).at(-1)!)
  expect(await screen.findByText("You're not linked with anyone.")).toBeTruthy()
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  await user.click(button('Link up with your partner'))
  expect(await screen.findByRole('button', { name: 'Invite my partner' })).toBeTruthy()
})

it('deletes the account only once the word is typed, then logs out', async () => {
  await open()
  await user.click(button('Delete my account'))
  await user.click(button('Delete for good'))
  expect(screen.getByRole('alert').textContent).toMatch(/Type delete/)
  expect(fake.state.deleted).toBe(false)
  await user.type(screen.getByLabelText(/to confirm/), 'Delete')
  await user.click(button('Delete for good'))
  expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeTruthy()
  expect([fake.state.deleted, fake.state.signedOut]).toEqual([true, true])
})

it('stays signed in and says so when deleting fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await open()
  await user.click(button('Delete my account'))
  await user.type(screen.getByLabelText(/to confirm/), 'delete')
  fake.state.failNext = new Error('down')
  await user.click(button('Delete for good'))
  expect((await screen.findByRole('alert')).textContent).toMatch(/went wrong/)
  expect(fake.state.signedOut).toBe(false)
})

it('downloads your data as a file', async () => {
  fake.state.add(ME, 'Read')
  const made = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await open()
  clicked.mockClear()
  await user.click(button('Download my data'))
  await waitFor(() => expect(clicked).toHaveBeenCalledTimes(1))
  const file = made.mock.calls[0]![0] as File
  expect(file.name).toMatch(/^trackcou-\d{4}-\d\d-\d\d\.json$/)
  expect(JSON.parse(await file.text()).tasks[0].title).toBe('Read')
})

it('puts all of your own data in the file, and none of your partner\'s', () => {
  const { store, goals, add, addGoal } = fake.state
  const read = add(ME, 'Read', { isPrivate: true, startsOn: '2026-12-01', schedules: [{ from: '2026-12-01', days: [1, 3] }, { from: '2026-12-10', days: null }] })
  store.done.add(`${read.id} 2026-12-09`).add(`${read.id} 2026-12-07`)
  store.rest.add(`${ME} 2026-12-08`).add(`${MIA} 2026-12-09`)
  add(MIA, 'Pilates')
  const swim = addGoal(ME, 'Swim', { kind: 'count', target: 8 }), bike = addGoal(ME, 'Bike', { kind: 'steps', period: 'long', steps: ['Parts'] })
  goals.counts[`${swim.id} 2026-11`] = 5
  goals.stepsDone.add(`${bike.steps[0]!.id} all`)
  addGoal(MIA, 'Shop')
  expect(exportData(ME, 'Alex', store, goals)).toEqual({
    app: 'Trackcou', name: 'Alex', restDays: ['2026-12-08'],
    tasks: [{ title: 'Read', private: true, repeats: true, startsOn: '2026-12-01', endedOn: null, doneOn: ['2026-12-07', '2026-12-09'],
      repeatDays: [{ from: '2026-12-01', days: ['Monday', 'Wednesday'] }, { from: '2026-12-10', days: 'every day' }] }],
    goals: [
      { title: 'Swim', private: false, period: 'monthly', target: 8, progress: { '2026-11': 5 } },
      { title: 'Bike', private: false, period: 'long-term', steps: [{ title: 'Parts', doneIn: ['all'] }] }],
  })
})
