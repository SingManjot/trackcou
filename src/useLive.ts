import { useEffect, useRef } from 'react'
import * as api from './api'

const SETTLE = 250 // one change can send several nudges
const FALLBACK = 60_000

/** Calls refresh after a change by either of you, when the app comes back to the front, and every minute if live updates are down. */
export function useLive(userId: string, refresh: () => void) {
  const latest = useRef(refresh)
  useEffect(() => { latest.current = refresh })
  useEffect(() => {
    let live = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(() => latest.current(), SETTLE)
    }
    const visible = () => { if (!document.hidden) soon() }
    const stop = api.onNudge(userId, soon, (now) => {
      if (now && !live) soon() // catch up on anything missed while disconnected
      live = now
    })
    const poll = setInterval(() => { if (!live && !document.hidden) soon() }, FALLBACK)
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('online', soon)
    return () => {
      stop()
      clearTimeout(timer)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('online', soon)
    }
  }, [userId])
}
