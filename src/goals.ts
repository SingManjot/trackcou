/** Goal types and progress. Monthly goals repeat, starting fresh each month. */

export type Period = 'monthly' | 'long'
export type Kind = 'check' | 'count' | 'steps'
export type Step = { id: string; title: string }
export type Goal = {
  id: string
  ownerId: string
  title: string
  period: Period
  kind: Kind
  target: number
  isPrivate: boolean
  steps: Step[]
}
/** counts is keyed by "goalId period" and stepsDone holds "stepId period". */
export type GoalsData = { goals: Goal[]; counts: Record<string, number>; stepsDone: Set<string> }

/** Progress is stored per month such as 2026-12, or under 'all' for long-term goals. */
export const periodKey = (goal: Pick<Goal, 'period'>, day: string) => (goal.period === 'long' ? 'all' : day.slice(0, 7))

export const countOf = (data: GoalsData, goal: Goal, day: string) => data.counts[`${goal.id} ${periodKey(goal, day)}`] ?? 0
export const stepDone = (data: GoalsData, goal: Goal, step: Step, day: string) => data.stepsDone.has(`${step.id} ${periodKey(goal, day)}`)

/** How far along a goal is, 0 to 1. */
export function progress(data: GoalsData, goal: Goal, day: string): number {
  if (goal.kind === 'steps')
    return goal.steps.length ? goal.steps.filter((s) => stepDone(data, goal, s, day)).length / goal.steps.length : 0
  return Math.min(1, countOf(data, goal, day) / (goal.kind === 'count' ? goal.target : 1))
}
