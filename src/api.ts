import { supabase } from './supabase'

/** Everything the screens ask of Supabase, in one place. */

export type Account = { name: string | null; partner: { name: string | null } | null }

export const configured = supabase !== null

const db = () => {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

/** suggestedName is the first name from Google, to save typing. */
export type User = { id: string; suggestedName: string }

/** Calls back with the signed-in person, or null, now and on every change. */
export function onUser(callback: (user: User | null) => void): () => void {
  const { data } = db().auth.onAuthStateChange((_event, session) => {
    const full: unknown = session?.user.user_metadata.full_name
    callback(session && { id: session.user.id, suggestedName: typeof full === 'string' ? full.trim().split(/\s+/)[0]!.slice(0, 40) : '' })
  })
  return () => data.subscription.unsubscribe()
}

/** Leaves the app for Google's page, which returns here signed in. */
export async function signInWithGoogle() {
  const { error } = await db().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin, queryParams: { prompt: 'select_account' } },
  })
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
