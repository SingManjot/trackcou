// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as real from '../src/api'
import { App } from '../src/App'

vi.mock('../src/api', () => ({
  configured: true, onUser: vi.fn(), signInWithGoogle: vi.fn(), signOut: vi.fn(),
  getAccount: vi.fn(), saveName: vi.fn(), createInvite: vi.fn(), joinCouple: vi.fn(),
  loadToday: vi.fn(), loadGoals: vi.fn(), loadHistory: vi.fn(), getCouple: vi.fn(), onNudge: vi.fn(),
}))
const api = vi.mocked(real)
const user = userEvent.setup()
const click = (name: RegExp | string) => user.click(screen.getByRole('button', { name }))

const ME: real.User = { id: 'me', suggestedName: 'Alexander' }
let setUser: (user: real.User | null) => void
let account: real.Account

beforeEach(() => {
  vi.resetAllMocks()
  history.replaceState(null, '', '/')
  localStorage.clear()
  api.loadToday.mockResolvedValue({ tasks: [], done: new Set(), rest: new Set() })
  api.loadHistory.mockResolvedValue({ tasks: [], done: new Set(), rest: new Set() })
  api.getCouple.mockResolvedValue({ id: 'c', reward: 'Date night' })
  api.loadGoals.mockResolvedValue({ goals: [], counts: {}, stepsDone: new Set() })
  api.onNudge.mockReturnValue(() => {})
  account = { name: null, partner: null }
  api.onUser.mockImplementation((cb) => { setUser = cb; queueMicrotask(() => cb(null)); return () => {} })
  api.signInWithGoogle.mockImplementation(async () => setUser(ME))
  api.signOut.mockImplementation(async () => setUser(null))
  api.getAccount.mockImplementation(async () => account)
  api.saveName.mockImplementation(async (_, name) => { account = { ...account, name } })
  api.joinCouple.mockImplementation(async () => { account = { ...account, partner: { id: 'mia', name: 'Mia' } } })
  api.createInvite.mockResolvedValue('ABCD12345678')
})
afterEach(cleanup)

const signedIn = async (a: real.Account) => {
  account = a
  api.onUser.mockImplementation((cb) => { setUser = cb; queueMicrotask(() => cb(ME)); return () => {} })
  render(<App />)
}

describe('logging in', () => {
  it('goes from Google to name to linking to done', async () => {
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    const name = await screen.findByLabelText<HTMLInputElement>('Name')
    expect(name.value).toBe('Alexander')
    await user.clear(name)
    await user.type(name, ' Alex ')
    await click('Continue')
    expect(api.saveName).toHaveBeenCalledWith('me', 'Alex')
    await user.click(await screen.findByRole('button', { name: 'I have a code' }))
    await user.type(screen.getByLabelText('Partner code'), 'abcd-1234-5678')
    await click('Link up')
    expect(await screen.findByRole('button', { name: 'Mia' })).toBeTruthy()
  })
  it.each([
    ['/?error=access_denied', /was cancelled/],
    ['/#error=access_denied&error_description=x', /was cancelled/],
    ['/?error=server_error&error_code=unexpected_failure', /Something went wrong/],
    ['/?code=abc', /didn't finish/],
  ])('explains a failed return from Google: %s', async (url, message) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    history.replaceState(null, '', url)
    render(<App />)
    expect((await screen.findByRole('alert')).textContent).toMatch(message)
    // React cleans the address just after the message appears.
    await waitFor(() => expect(location.search + location.hash).toBe(''))
  })
  it('explains when Google cannot be reached', async () => {
    api.signInWithGoogle.mockRejectedValueOnce({ code: 'over_request_rate_limit' })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Continue with Google' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Too many tries/)
  })
})

describe('linking', () => {
  it('shows the invite code and moves on when the partner joins', async () => {
    await signedIn({ name: 'Alex', partner: null })
    await user.click(await screen.findByRole('button', { name: 'Invite my partner' }))
    expect(await screen.findByText('ABCD-1234-5678')).toBeTruthy()
    account = { name: 'Alex', partner: { id: 'mia', name: null } }
    document.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByRole('button', { name: 'Your partner' })).toBeTruthy()
  })
  it('explains a bad partner code', async () => {
    api.joinCouple.mockRejectedValueOnce({ code: 'P0001', message: 'own_code' })
    await signedIn({ name: 'Alex', partner: null })
    await user.click(await screen.findByRole('button', { name: 'I have a code' }))
    await user.type(screen.getByLabelText('Partner code'), 'ABCD')
    await click('Link up')
    expect((await screen.findByRole('alert')).textContent).toMatch(/your own code/)
  })
  it('can be skipped and picked up later', async () => {
    await signedIn({ name: 'Alex', partner: null })
    await user.click(await screen.findByRole('button', { name: 'Skip for now' }))
    await user.click(await screen.findByRole('button', { name: 'Link up with your partner' }))
    expect(screen.getByRole('button', { name: 'Invite my partner' })).toBeTruthy()
  })
})

it('offers a retry when the account cannot load, and logs out', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  api.getAccount.mockRejectedValueOnce(new Error('down'))
  await signedIn({ name: 'Alex', partner: { id: 'mia', name: 'Mia' } })
  await user.click(await screen.findByRole('button', { name: 'Try again' }))
  await user.click(await screen.findByRole('link', { name: 'Settings' }))
  await user.click(await screen.findByRole('button', { name: 'Log out' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy())
})
