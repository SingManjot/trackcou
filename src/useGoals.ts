import * as api from './api'
import { periodKey, type Goal, type Step } from './goals'
import { today } from './tasks'
import { toggled, useSynced } from './useSynced'

const load = () => api.loadGoals(['all', today().slice(0, 7)])

export function useGoals() {
  const { change, ...rest } = useSynced(load)
  return {
    ...rest,
    setChecked: (goal: Goal, day: string, on: boolean) => {
      const key = periodKey(goal, day)
      change((d) => ({ ...d, counts: { ...d.counts, [`${goal.id} ${key}`]: on ? 1 : 0 } }), () => api.setGoalChecked(goal.id, key, on))
    },
    bump: (goal: Goal, day: string, by: 1 | -1) => {
      const key = periodKey(goal, day), at = `${goal.id} ${key}`
      change((d) => ({ ...d, counts: { ...d.counts, [at]: Math.max(0, (d.counts[at] ?? 0) + by) } }), () => api.bumpGoal(goal.id, key, by))
    },
    setStep: (goal: Goal, step: Step, day: string, on: boolean) => {
      const key = periodKey(goal, day)
      change((d) => ({ ...d, stepsDone: toggled(d.stepsDone, `${step.id} ${key}`, on) }), () => api.setStepDone(step.id, key, on))
    },
  }
}
