import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Task, TodayData } from './tasks'

/** Everything the screens ask of Supabase, in one place. */

export type Account = { name: string | null; partner: { id: string; name: string | null } | null }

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
  return { name: me.display_name, partner: partner ? { id: partner.id, name: partner.display_name } : null }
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

// ----------------------------------------------------------------- today

/** Your tasks and your partner's shared ones, with ticks and rest days since a date. */
export async function loadToday(since: string): Promise<TodayData> {
  const [tasks, ticks, rests] = await Promise.all([
    db().from('tasks')
      .select('id, owner_id, title, is_private, is_once, starts_on, ends_on, task_schedules(effective_from, days)')
      .or(`ends_on.is.null,ends_on.gt.${since}`)
      .or(`is_once.eq.false,starts_on.gte.${since}`)
      .order('created_at'),
    db().from('completions').select('task_id, done_on').gte('done_on', since),
    db().from('rest_days').select('user_id, day').gte('day', since),
  ])
  const error = tasks.error ?? ticks.error ?? rests.error
  if (error) throw error
  return {
    tasks: tasks.data!.map((t) => ({
      id: t.id, ownerId: t.owner_id, title: t.title, isPrivate: t.is_private, isOnce: t.is_once, startsOn: t.starts_on, endsOn: t.ends_on,
      schedules: t.task_schedules
        .map((s: { effective_from: string; days: number[] | null }) => ({ from: s.effective_from, days: s.days }))
        .sort((a: { from: string }, b: { from: string }) => a.from.localeCompare(b.from)),
    })),
    done: new Set(ticks.data!.map((c) => `${c.task_id} ${c.done_on}`)),
    rest: new Set(rests.data!.map((r) => `${r.user_id} ${r.day}`)),
  }
}

export type TaskDraft = { id: string | null; title: string; isPrivate: boolean; isOnce: boolean; days: number[] | null; day: string; today: string }

export async function saveTask(d: TaskDraft): Promise<string> {
  const { data, error } = await db().rpc('save_task', {
    p_id: d.id, p_title: d.title, p_private: d.isPrivate, p_once: d.isOnce, p_days: d.days, p_day: d.day, p_today: d.today,
  })
  if (error) throw error
  return data
}

/** Routines with a past are ended, so earlier days keep their score. Anything else is deleted. */
export async function removeTask(task: Task, today: string) {
  const table = db().from('tasks')
  const { error } = await (!task.isOnce && task.startsOn < today
    ? table.update({ ends_on: today }).eq('id', task.id)
    : table.delete().eq('id', task.id))
  if (error) throw error
}

export async function setDone(taskId: string, day: string, done: boolean) {
  const table = db().from('completions')
  const { error } = await (done
    ? table.upsert({ task_id: taskId, done_on: day }, { onConflict: 'task_id,done_on', ignoreDuplicates: true })
    : table.delete().eq('task_id', taskId).eq('done_on', day))
  if (error) throw error
}

export async function setRest(userId: string, day: string, rest: boolean) {
  const table = db().from('rest_days')
  const { error } = await (rest
    ? table.upsert({ user_id: userId, day }, { onConflict: 'user_id,day', ignoreDuplicates: true })
    : table.delete().eq('user_id', userId).eq('day', day))
  if (error) throw error
}

/** Calls back when you or your partner change something, and whenever the live connection opens or drops. */
export function onNudge(userId: string, changed: () => void, connected: (live: boolean) => void): () => void {
  const client = db()
  let stopped = false
  let channel: RealtimeChannel | undefined
  void client.realtime.setAuth().then(() => {
    if (stopped) return
    channel = client
      .channel(`user:${userId}`, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, changed)
      .subscribe((status) => connected(status === 'SUBSCRIBED'))
  })
  return () => {
    stopped = true
    if (channel) void client.removeChannel(channel)
  }
}
