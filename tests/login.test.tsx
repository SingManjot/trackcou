// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as real from '../src/api'
import { App } from '../src/App'

vi.mock('../src/api', () => ({
  configured: true, onUser: vi.fn(), sendCode: vi.fn(), verifyCode: vi.fn(), signOut: vi.fn(),
  getAccount: vi.fn(), saveName: vi.fn(), createInvite: vi.fn(), joinCouple: vi.fn(),
}))
const api = vi.mocked(real)
const user = userEvent.setup()
const click = (name: RegExp | string) => user.click(screen.getByRole('button', { name }))

let setUser: (id: string | null) => void
let account: real.Account

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  account = { name: null, partner: null }
  api.onUser.mockImplementation((cb) => { setUser = cb; queueMicrotask(() => cb(null)); return () => {} })
  api.verifyCode.mockImplementation(async () => setUser('me'))
  api.signOut.mockImplementation(async () => setUser(null))
  api.getAccount.mockImplementation(async () => account)
  api.saveName.mockImplementation(async (_, name) => { account = { ...account, name } })
  api.joinCouple.mockImplementation(async () => { account = { ...account, partner: { name: 'Mia' } } })
  api.createInvite.mockResolvedValue('ABCD12345678')
})
afterEach(cleanup)

const signedIn = async (a: real.Account) => {
  account = a
  api.onUser.mockImplementation((cb) => { setUser = cb; queueMicrotask(() => cb('me')); return () => {} })
  render(<App />)
}

describe('logging in', () => {
  it('goes from email to code to name to linking to done', async () => {
    render(<App />)
    await user.type(await screen.findByLabelText('Email'), ' alex@example.com ')
    await click('Email me a code')
    expect(api.sendCode).toHaveBeenCalledWith('alex@example.com')
    await user.type(await screen.findByLabelText('Code'), '123 456')
    await click('Log in')
    expect(api.verifyCode).toHaveBeenCalledWith('alex@example.com', '123456')
    await user.type(await screen.findByLabelText('Name'), ' Alex ')
    await click('Continue')
    expect(api.saveName).toHaveBeenCalledWith('me', 'Alex')
    await user.click(await screen.findByRole('button', { name: 'I have a code' }))
    await user.type(screen.getByLabelText('Partner code'), 'abcd-1234-5678')
    await click('Link up')
    expect(await screen.findByRole('heading', { name: 'You and Mia are linked' })).toBeTruthy()
  })
  it('explains a wrong code and lets you try again', async () => {
    api.verifyCode.mockRejectedValueOnce({ code: 'otp_expired' })
    localStorage.setItem('trackcou-login', JSON.stringify({ email: 'a@example.com', sentAt: Date.now() }))
    render(<App />)
    await user.type(await screen.findByLabelText('Code'), '000000')
    await click('Log in')
    expect((await screen.findByRole('alert')).textContent).toMatch(/wrong or has expired/)
    await click('Log in')
    expect(await screen.findByLabelText('Name')).toBeTruthy()
    expect(localStorage.getItem('trackcou-login')).toBeNull()
  })
  it('stays on the code step after a reload, until the code is too old', async () => {
    const at = (age: number) => localStorage.setItem('trackcou-login', JSON.stringify({ email: 'a@example.com', sentAt: Date.now() - age }))
    at(5 * 60_000)
    render(<App />)
    expect(await screen.findByLabelText('Code')).toBeTruthy()
    cleanup()
    at(61 * 60_000)
    render(<App />)
    expect(await screen.findByLabelText('Email')).toBeTruthy()
  })
  it('holds back a new code for a minute', async () => {
    localStorage.setItem('trackcou-login', JSON.stringify({ email: 'a@example.com', sentAt: Date.now() }))
    render(<App />)
    expect((await screen.findByRole<HTMLButtonElement>('button', { name: /New code in/ })).disabled).toBe(true)
    expect(api.sendCode).not.toHaveBeenCalled()
  })
})

describe('linking', () => {
  it('shows the invite code and moves on when the partner joins', async () => {
    await signedIn({ name: 'Alex', partner: null })
    await user.click(await screen.findByRole('button', { name: 'Invite my partner' }))
    expect(await screen.findByText('ABCD-1234-5678')).toBeTruthy()
    account = { name: 'Alex', partner: { name: null } }
    document.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByRole('heading', { name: 'You and your partner are linked' })).toBeTruthy()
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
    await click('Link up with your partner')
    expect(screen.getByRole('button', { name: 'Invite my partner' })).toBeTruthy()
  })
})

it('offers a retry when the account cannot load, and logs out', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  api.getAccount.mockRejectedValueOnce(new Error('down'))
  await signedIn({ name: 'Alex', partner: { name: 'Mia' } })
  await user.click(await screen.findByRole('button', { name: 'Try again' }))
  await user.click(await screen.findByRole('button', { name: 'Log out' }))
  await waitFor(() => expect(screen.getByLabelText('Email')).toBeTruthy())
})
