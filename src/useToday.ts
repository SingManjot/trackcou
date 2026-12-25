import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './api'
import { explain } from './errors'
import { addDays, today, type TodayData } from './tasks'

export const PAST_DAYS = 6

/**
 * Holds the Today data. Ticks show at once and are sent in order, one at a
 * time. If one fails, the screen goes back to what the server last said.
 */
export function useToday() {
  const [data, setData] = useState<TodayData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const server = useRef<TodayData | null>(null)
  const version = useRef(0)
  const waiting = useRef(0)
  const queue = useRef(Promise.resolve())

  const reload = useCallback(async () => {
    const mine = ++version.current
    try {
      const fresh = await api.loadToday(addDays(today(), -PAST_DAYS))
      // Skip an answer that a newer load or an unsent tick has overtaken.
      if (mine !== version.current || waiting.current) return
      server.current = fresh
      setData(fresh)
    } catch (e) {
      if (mine === version.current) setError(explain(e))
    }
  }, [])
  useEffect(() => { void reload() }, [reload])

  const change = useCallback((apply: (d: TodayData) => TodayData, send: () => Promise<void>) => {
    version.current++
    waiting.current++
    setError(null)
    setData((d) => d && apply(d))
    queue.current = queue.current.then(async () => {
      let failed = false
      try {
        await send()
      } catch (e) {
        failed = true
        setError(explain(e))
      }
      waiting.current--
      if (failed && !waiting.current) setData(server.current)
      if (!waiting.current) await reload()
    })
  }, [reload])

  const toggled = (set: Set<string>, key: string, on: boolean) => {
    const next = new Set(set)
    if (on) next.add(key)
    else next.delete(key)
    return next
  }
  const setDone = (taskId: string, day: string, on: boolean) =>
    change((d) => ({ ...d, done: toggled(d.done, `${taskId} ${day}`, on) }), () => api.setDone(taskId, day, on))
  const setRest = (userId: string, day: string, on: boolean) =>
    change((d) => ({ ...d, rest: toggled(d.rest, `${userId} ${day}`, on) }), () => api.setRest(userId, day, on))

  return { data, error, clearError: () => setError(null), reload, setDone, setRest }
}
