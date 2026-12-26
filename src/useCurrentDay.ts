import { useEffect, useState } from 'react'
import { today } from './tasks'

/** Today's date, noticing when midnight passes with the app open. */
export function useCurrentDay(onNewDay: () => void) {
  const [now, setNow] = useState(today)
  useEffect(() => {
    const check = () => {
      if (today() === now) return
      setNow(today())
      onNewDay()
    }
    const t = setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', check)
    }
  }, [now, onNewDay])
  return now
}
