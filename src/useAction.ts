import { useState } from 'react'
import { explain } from './errors'

/** Runs one request at a time and keeps its busy state and error message. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (action: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}
