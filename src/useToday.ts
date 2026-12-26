import * as api from './api'
import { addDays, today } from './tasks'
import { toggled, useSynced } from './useSynced'

export const PAST_DAYS = 6
const load = () => api.loadToday(addDays(today(), -PAST_DAYS))

export function useToday() {
  const { change, ...rest } = useSynced(load)
  return {
    ...rest,
    setDone: (taskId: string, day: string, on: boolean) =>
      change((d) => ({ ...d, done: toggled(d.done, `${taskId} ${day}`, on) }), () => api.setDone(taskId, day, on)),
    setRest: (userId: string, day: string, on: boolean) =>
      change((d) => ({ ...d, rest: toggled(d.rest, `${userId} ${day}`, on) }), () => api.setRest(userId, day, on)),
  }
}
