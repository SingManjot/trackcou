import type * as real from '../src/api'
import type { Goal, GoalsData } from '../src/goals'
import { addDays, today, type Task, type TodayData } from '../src/tasks'

/** An in-memory stand-in for src/api.ts, holding one linked couple. */
export const ME = 'me'
export const MIA = 'mia'

export function createFakeApi() {
  let next = 0
  let nudge = () => {}
  let signal: (user: real.User | null) => void = () => {}
  let connected: (live: boolean) => void = () => {}
  const store: TodayData = { tasks: [], done: new Set(), rest: new Set() }
  const goals: GoalsData = { goals: [], counts: {}, stepsDone: new Set() }
  const state = {
    store,
    goals,
    deleted: false,
    signedOut: false,
    couple: { id: 'c', reward: 'Date night' },
    account: { name: 'Alex', partner: { id: MIA, name: 'Mia' } } as real.Account,
    /** What the next write should fail with. */
    failNext: null as unknown,
    nudge: () => nudge(),
    connect: (live: boolean) => connected(live),
    add(ownerId: string, title: string, more: Partial<Task> = {}) {
      const task: Task = { id: `t${++next}`, ownerId, title, isPrivate: false, isOnce: false, startsOn: addDays(today(), -30), endsOn: null, schedules: [], ...more }
      store.tasks = [...store.tasks, task]
      return task
    },
    addGoal(ownerId: string, title: string, more: Partial<Omit<Goal, 'steps'>> & { steps?: string[] } = {}) {
      const goal: Goal = {
        id: `g${++next}`, ownerId, title, period: 'monthly', kind: 'check', target: 1, isPrivate: false,
        ...more, steps: (more.steps ?? []).map((s) => ({ id: `s${++next}`, title: s })),
      }
      goals.goals = [...goals.goals, goal]
      return goal
    },
  }
  const write = async (apply: () => void) => {
    await Promise.resolve()
    const error = state.failNext
    state.failNext = null
    if (error) throw error
    apply()
  }
  const put = (set: Set<string>, key: string, on: boolean) => (on ? set.add(key) : set.delete(key))
  const api: typeof real = {
    configured: true,
    onUser: (cb) => { signal = cb; queueMicrotask(() => cb({ id: ME, suggestedName: 'Alex' })); return () => {} },
    signInWithGoogle: async () => {}, signOut: async () => { state.signedOut = true; signal(null) }, saveName: (_id, name) => write(() => { state.account = { ...state.account, name } }),
    createInvite: async () => 'ABCD12345678', joinCouple: async () => {},
    getAccount: async () => state.account,
    loadToday: async () => ({ tasks: [...store.tasks], done: new Set(store.done), rest: new Set(store.rest) }),
    leaveCouple: () => write(() => { state.account = { ...state.account, partner: null } }),
    deleteAccount: () => write(() => { state.deleted = true }),
    loadEverything: async () => ({ data: { ...store }, goals: { ...goals } }),
    allRows: async () => [],
    getCouple: async () => ({ ...state.couple }),
    saveReward: (_id, reward) => write(() => { state.couple.reward = reward }),
    loadHistory: async (userId) => ({
      tasks: store.tasks.filter((t) => t.ownerId === userId && !t.isOnce && !t.endsOn), done: new Set(store.done), rest: new Set(store.rest),
    }),
    saveTask: async (d) => {
      const old = store.tasks.find((t) => t.id === d.id)
      await write(() => {
        const task = old ?? state.add(ME, d.title, { startsOn: d.isOnce ? d.day : d.today })
        store.tasks = store.tasks.map((t) => t.id !== task.id ? t : {
          ...t, title: d.title, isPrivate: d.isPrivate, isOnce: d.isOnce,
          schedules: d.isOnce ? [] : [...t.schedules, { from: d.today, days: d.days }],
        })
      })
      return d.id ?? `t${next}`
    },
    removeTask: (task) => write(() => { store.tasks = store.tasks.filter((t) => t.id !== task.id) }),
    setDone: (id, day, on) => write(() => { put(store.done, `${id} ${day}`, on) }),
    setRest: (id, day, on) => write(() => { put(store.rest, `${id} ${day}`, on) }),
    loadGoals: async () => ({ goals: [...goals.goals], counts: { ...goals.counts }, stepsDone: new Set(goals.stepsDone) }),
    saveGoal: (d) => write(() => {
      if (!d.id) return void state.addGoal(ME, d.title, { ...d, id: `g${++next}`, steps: d.steps.map((s) => s.title) })
      goals.goals = goals.goals.map((g) => g.id !== d.id ? g : {
        ...g, title: d.title, isPrivate: d.isPrivate, target: d.target, steps: d.steps.map((s) => ({ id: s.id ?? `s${++next}`, title: s.title })),
      })
    }),
    removeGoal: (id) => write(() => { goals.goals = goals.goals.filter((g) => g.id !== id) }),
    setGoalChecked: (id, key, on) => write(() => { goals.counts[`${id} ${key}`] = on ? 1 : 0 }),
    bumpGoal: (id, key, by) => write(() => { goals.counts[`${id} ${key}`] = Math.max(0, (goals.counts[`${id} ${key}`] ?? 0) + by) }),
    setStepDone: (id, key, on) => write(() => { put(goals.stepsDone, `${id} ${key}`, on) }),
    onNudge: (_id, changed, isLive) => { nudge = changed; connected = isLive; return () => {} },
  }
  return { api, state }
}
