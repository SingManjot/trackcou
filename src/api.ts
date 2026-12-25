import { supabase } from './supabase'

/** Everything the screens ask of Supabase, in one place. */

export type Account = { name: string | null; partner: { name: string | null } | null }

export const configured = supabase !== null

const db = () => {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

/** Calls back with the signed-in person's id, or null, now and on every change. */
export function onUser(callback: (id: string | null) => void): () => void {
  const { data } = db().auth.onAuthStateChange((_event, session) => callback(session?.user.id ?? null))
  return () => data.subscription.unsubscribe()
}

export async function sendCode(email: string) {
  const { error } = await db().auth.signInWithOtp({ email })
  if (error) throw error
}

export async function verifyCode(email: string, token: string) {
  const { error } = await db().auth.verifyOtp({ email, token, type: 'email' })
  if (error) throw error
}

export async function signOut() {
  const { error } = await db().auth.signOut({ scope: 'local' })
  if (error) throw error
}

export async function getAccount(userId: string): Promise<Account> {
  // The database returns only your own profile and your partner's.
  const { data, error } = await db().from('profiles').select('id, display_name')
  if (error) throw error
  const me = data.find((p) => p.id === userId)
  if (!me) throw new Error('profile_missing')
  const partner = data.find((p) => p.id !== userId)
  return { name: me.display_name, partner: partner ? { name: partner.display_name } : null }
}

export async function saveName(userId: string, name: string) {
  const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const { error } = await db().from('profiles').update({ display_name: name, time_zone }).eq('id', userId)
  if (error) throw error
}

export async function createInvite(): Promise<string> {
  const { data, error } = await db().rpc('create_invite')
  if (error) throw error
  return data
}

export async function joinCouple(code: string) {
  const { error } = await db().rpc('join_couple', { code })
  if (error) throw error
}
