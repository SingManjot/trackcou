import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Goal, GoalsData } from './goals'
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

/** Stops sharing for both of you. Each keeps their own data. */
export async function leaveCouple() {
  const { error } = await db().rpc('leave_couple')
  if (error) throw error
}

/** Erases the signed-in person and everything they own. */
export async function deleteAccount() {
  const { error } = await db().rpc('delete_account')
  if (error) throw error
}

// ----------------------------------------------------------------- today

const PAGE = 1000 // the most rows Supabase returns at once

/** Reads every page of a query. It must have a fixed order. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1)
    if (error) throw error
    rows.push(...data!)
    if (data!.length < PAGE) return rows
  }
}

const TASK = 'id, owner_id, title, is_private, is_once, starts_on, ends_on, task_schedules(effective_from, days)'
type TaskRow = {
  id: string; owner_id: string; title: string; is_private: boolean; is_once: boolean; starts_on: string; ends_on: string | null
  task_schedules: { effective_from: string; days: number[] | null }[]
}
const toTask = (t: TaskRow): Task => ({
  id: t.id, ownerId: t.owner_id, title: t.title, isPrivate: t.is_private, isOnce: t.is_once, startsOn: t.starts_on, endsOn: t.ends_on,
  schedules: t.task_schedules
    .map((s) => ({ from: s.effective_from, days: s.days }))
    .sort((a, b) => a.from.localeCompare(b.from)),
})

/** Your tasks and your partner's shared ones, with ticks and rest days since a date. */
export async function loadToday(since: string): Promise<TodayData> {
  const [tasks, ticks, rests] = await Promise.all([
    allRows<TaskRow>((a, b) => db().from('tasks').select(TASK)
      .or(`ends_on.is.null,ends_on.gt.${since}`)
      .or(`is_once.eq.false,starts_on.gte.${since}`)
      .order('created_at').order('id').range(a, b)),
    allRows<{ task_id: string; done_on: string }>((a, b) =>
      db().from('completions').select('task_id, done_on').gte('done_on', since).order('done_on').order('task_id').range(a, b)),
    allRows<{ user_id: string; day: string }>((a, b) =>
      db().from('rest_days').select('user_id, day').gte('day', since).order('day').order('user_id').range(a, b)),
  ])
  return {
    tasks: tasks.map(toTask),
    done: new Set(ticks.map((c) => `${c.task_id} ${c.done_on}`)),
    rest: new Set(rests.map((r) => `${r.user_id} ${r.day}`)),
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

// ----------------------------------------------------------------- goals

/** Your goals and your partner's shared ones, with progress for the given periods, or for all time. */
export async function loadGoals(periods?: string[]): Promise<GoalsData> {
  const all = db().from('goals')
    .select('id, owner_id, title, period, kind, target, is_private, goal_progress(period_key, count), goal_steps(id, title, position, goal_step_completions(period_key))')
  const wanted = periods ? all.in('goal_progress.period_key', periods).in('goal_steps.goal_step_completions.period_key', periods) : all
  const { data, error } = await wanted
    .order('created_at')
    .order('position', { referencedTable: 'goal_steps' })
  if (error) throw error
  const out: GoalsData = { goals: [], counts: {}, stepsDone: new Set() }
  for (const g of data) {
    out.goals.push({
      id: g.id, ownerId: g.owner_id, title: g.title, period: g.period, kind: g.kind, target: g.target, isPrivate: g.is_private,
      steps: g.goal_steps.map((s) => ({ id: s.id, title: s.title })),
    })
    for (const p of g.goal_progress) out.counts[`${g.id} ${p.period_key}`] = p.count
    for (const s of g.goal_steps) for (const c of s.goal_step_completions) out.stepsDone.add(`${s.id} ${c.period_key}`)
  }
  return out
}

export type GoalDraft = Pick<Goal, 'title' | 'isPrivate' | 'period' | 'kind' | 'target'> & { id: string | null; steps: { id: string | null; title: string }[] }

export async function saveGoal(g: GoalDraft) {
  const { error } = await db().rpc('save_goal', {
    p_id: g.id, p_title: g.title, p_private: g.isPrivate, p_period: g.period, p_kind: g.kind, p_target: g.target, p_steps: g.steps,
  })
  if (error) throw error
}

export async function removeGoal(id: string) {
  const { error } = await db().from('goals').delete().eq('id', id)
  if (error) throw error
}

export async function setGoalChecked(goalId: string, period: string, on: boolean) {
  const { error } = await db().from('goal_progress').upsert({ goal_id: goalId, period_key: period, count: on ? 1 : 0 })
  if (error) throw error
}

export async function bumpGoal(goalId: string, period: string, by: number) {
  const { error } = await db().rpc('bump_goal', { p_id: goalId, p_key: period, p_by: by })
  if (error) throw error
}

export async function setStepDone(stepId: string, period: string, done: boolean) {
  const table = db().from('goal_step_completions')
  const { error } = await (done
    ? table.upsert({ step_id: stepId, period_key: period }, { onConflict: 'step_id,period_key', ignoreDuplicates: true })
    : table.delete().eq('step_id', stepId).eq('period_key', period))
  if (error) throw error
}

// -------------------------------------------------------------- progress

/** Your current routines with every tick and rest day so far. */
export const loadHistory = (userId: string) => loadOwn(userId, true)

/** All you have stored, including one-offs and deleted routines. */
export async function loadEverything(userId: string): Promise<{ data: TodayData; goals: GoalsData }> {
  const [data, goals] = await Promise.all([loadOwn(userId, false), loadGoals()])
  return { data, goals }
}

async function loadOwn(userId: string, onlyRoutines: boolean): Promise<TodayData> {
  const [tasks, ticks, rests] = await Promise.all([
    allRows<TaskRow>((a, b) => {
      const all = db().from('tasks').select(TASK).eq('owner_id', userId)
      return (onlyRoutines ? all.eq('is_once', false).is('ends_on', null) : all).order('created_at').order('id').range(a, b)
    }),
    allRows<{ task_id: string; done_on: string }>((a, b) => {
      const all = db().from('completions').select('task_id, done_on, tasks!inner(id)').eq('tasks.owner_id', userId)
      return (onlyRoutines ? all.eq('tasks.is_once', false).is('tasks.ends_on', null) : all).order('done_on').order('task_id').range(a, b)
    }),
    allRows<{ day: string }>((a, b) => db().from('rest_days').select('day').eq('user_id', userId).order('day').range(a, b)),
  ])
  return {
    tasks: tasks.map(toTask),
    done: new Set(ticks.map((c) => `${c.task_id} ${c.done_on}`)),
    rest: new Set(rests.map((r) => `${userId} ${r.day}`)),
  }
}

// ------------------------------------------------------------- dashboard

/** The couple you are in. The database returns no other. */
export async function getCouple(): Promise<{ id: string; reward: string }> {
  const { data, error } = await db().from('couples').select('id, reward').single()
  if (error) throw error
  return data
}

export async function saveReward(coupleId: string, reward: string) {
  const { error } = await db().from('couples').update({ reward }).eq('id', coupleId)
  if (error) throw error
}
