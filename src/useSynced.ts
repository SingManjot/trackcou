import { useCallback, useEffect, useRef, useState } from 'react'
import { explain } from './errors'

/**
 * Holds data from the server. Changes show at once and are sent in order, one
 * at a time. If one fails, the screen goes back to what the server last said.
 * Reloading keeps the old data on screen until the new data arrives. load must
 * be the same function on every render, and a new one loads again.
 */
export function useSynced<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null) // goes away once a load works
  const [synced, setSynced] = useState<T | null>(null)
  const server = useRef<T | null>(null)
  const version = useRef(0)
  const waiting = useRef(0)
  const queue = useRef(Promise.resolve())

  const reload = useCallback(async () => {
    const mine = ++version.current
    try {
      const fresh = await load()
      // Skip an answer that a newer load or an unsent change has overtaken.
      if (mine !== version.current || waiting.current) return
      server.current = fresh
      setSynced(fresh)
      setData(fresh)
      setLoadError(null)
    } catch (e) {
      if (mine === version.current) setLoadError(explain(e))
    }
  }, [load])
  useEffect(() => { void reload() }, [reload])

  const change = useCallback((apply: (d: T) => T, send: () => Promise<void>) => {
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

  const clearError = useCallback(() => { setError(null); setLoadError(null) }, [])
  /** synced is what the server last said, and is new after every load. */
  return { data, synced, error: error ?? loadError, clearError, reload, change }
}

export const toggled = (set: Set<string>, key: string, on: boolean) => {
  const next = new Set(set)
  if (on) next.add(key)
  else next.delete(key)
  return next
}
