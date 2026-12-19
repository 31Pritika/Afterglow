import { useState } from 'react'
import type { TypeView } from '../../lib/api'

/** A type's name without the leading "The", for tight rows. */
export const shortType = (t: TypeView) => t.name.replace(/^the\s+/i, '')

/** Run an async action once at a time, keeping its error for the screen. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return false
    setBusy(true)
    setError(null)
    try {
      await fn()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

export const screen = {
  exit: { opacity: 0, transition: { duration: 0.5 } },
  className: 'pb-24 pt-10 sm:pt-14',
}

/** "a call every Sunday" reads as the end of a sentence. */
export const promiseText = (p: string) => (p[1] && p[1] !== p[1].toUpperCase() ? p[0].toLowerCase() + p.slice(1) : p)
