import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ApiError, getRoom, type Creds, type PublicRoomView, type RoomView } from '../lib/api'

const POLL_MS = 1500

type State = {
  view: RoomView | PublicRoomView | null
  /** The last poll failed; the last good view is still shown. */
  reconnecting: boolean
  /** The room doesn't exist. */
  missing: boolean
}

/** Polls GET /api/rooms/:code every 1.5s while the tab is visible. The one sync mechanism. */
export function useRoom(code: string, creds: Creds | null) {
  const [state, setState] = useState<State>({ view: null, reconnecting: false, missing: false })
  const credsRef = useRef(creds)
  useLayoutEffect(() => {
    credsRef.current = creds
  }, [creds])
  const pollRef = useRef<() => void>(() => {})

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let controller: AbortController | undefined
    let alive = true

    const schedule = () => {
      clearTimeout(timer)
      if (alive && !document.hidden) timer = setTimeout(poll, POLL_MS)
    }

    async function poll() {
      clearTimeout(timer)
      controller?.abort()
      const mine = new AbortController()
      controller = mine
      try {
        const view = await getRoom(code, credsRef.current, mine.signal)
        if (!alive || mine.signal.aborted) return
        setState({ view, reconnecting: false, missing: false })
      } catch (e) {
        if (!alive || mine.signal.aborted) return
        if (e instanceof ApiError && e.status === 404) {
          setState({ view: null, reconnecting: false, missing: true })
          return // nothing to wait for
        }
        setState((s) => ({ ...s, reconnecting: true }))
      }
      schedule()
    }

    const onVisibility = () => {
      if (document.hidden) clearTimeout(timer)
      else poll()
    }

    pollRef.current = poll
    poll()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      alive = false
      clearTimeout(timer)
      controller?.abort()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [code])

  /** Poll now, e.g. right after joining (pass the new creds) or starting. */
  const refresh = useCallback((next?: Creds) => {
    if (next) credsRef.current = next
    pollRef.current()
  }, [])

  return { ...state, refresh }
}
