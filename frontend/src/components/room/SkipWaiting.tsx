import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import type { RoomView } from '../../lib/api'
import { QUIET_BUTTON } from './ui'

/** Host only: after 45s, with at least one answer in, move on without the stragglers. */
export default function SkipWaiting({ room, onAdvance }: { room: RoomView; onAdvance: () => Promise<void> }) {
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wait = room.advance_in

  useEffect(() => {
    if (wait === null) return
    // Re-armed on every poll with the server's fresh countdown, so client clocks don't matter.
    const t = setTimeout(() => setReady(true), wait * 1000)
    return () => clearTimeout(t)
  }, [wait])

  const everyone = room.submitted.length >= room.players.length
  const show = wait !== null && ready && room.submitted.length > 0 && !everyone

  const skip = async () => {
    setBusy(true)
    setError(null)
    try {
      await onAdvance()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          className="mt-10"
        >
          <button type="button" onClick={skip} disabled={busy} className={QUIET_BUTTON}>
            {busy ? 'Moving on…' : 'Don’t wait for everyone'}
          </button>
          <p className="mt-2 text-[0.82rem] text-fg-2">
            {room.submitted.length} of {room.players.length} have answered. The rest can catch up later.
          </p>
          {error && (
            <p role="alert" className="mt-3 text-[1rem] text-accent">
              {error}
            </p>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
