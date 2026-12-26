import { useCallback } from 'react'
import * as api from './api'
import { streak } from './race'
import { mondayOf } from './stats'
import { addDays } from './tasks'
import { useSynced } from './useSynced'

/** Reads far enough back for the past weeks, and further only while the streak is still going. */
async function load(people: [string, string], now: string) {
  const couple = api.getCouple()
  couple.catch(() => {}) // reported below, unless the tasks fail first
  for (let weeks = 12; ; weeks *= 2) {
    const since = addDays(mondayOf(now), -7 * weeks)
    const data = await api.loadToday(since)
    const { days, longer } = streak(data, people, now, since)
    if (!longer) return { data, days, couple: await couple }
  }
}

/** What the Dashboard shows. Holds nothing while you have no partner. */
export function useDashboard(userId: string, partnerId: string | null, now: string) {
  const { change, ...rest } = useSynced(useCallback(
    async () => (partnerId ? load([userId, partnerId], now) : null), [userId, partnerId, now]))
  return {
    ...rest,
    setReward: (coupleId: string, reward: string) =>
      change((d) => d && { ...d, couple: { ...d.couple, reward } }, () => api.saveReward(coupleId, reward)),
  }
}
