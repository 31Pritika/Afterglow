import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { skyBus } from '../../sky/bus'

const PAPER = '#f3f0e8'
const NIGHT = '#0a0c0f'
const DIM_MS = 700 // daylight dims to night
const IGNITE_MS = 650 // lanterns start lighting, one by one, just before the dim ends
const DONE_MS = 1150 // the room's words come in

/**
 * The signature moment: opening (or joining) a room. A full-screen layer of daylight dims to
 * night, then the lanterns light one by one. Reduced motion: a plain crossfade.
 * Waits for `ready` (the first room view) so there is a sky to light.
 */
export default function Dusk({ ready, label, onDone }: { ready: boolean; label: string; onDone: () => void }) {
  const reduce = useReducedMotion()
  const [dimmed, setDimmed] = useState(false)

  useEffect(() => {
    if (!ready) return
    const timers = reduce
      ? [setTimeout(() => skyBus.emit({ type: 'ignite' }), 0), setTimeout(onDone, 400)]
      : [
          setTimeout(() => skyBus.emit({ type: 'ignite' }), IGNITE_MS),
          setTimeout(() => setDimmed(true), DIM_MS),
          setTimeout(onDone, DONE_MS),
        ]
    return () => timers.forEach(clearTimeout)
  }, [ready, reduce, onDone])

  if (dimmed) return null
  return (
    <motion.div
      data-testid="dusk"
      data-no-spark
      data-state={ready ? 'dimming' : 'waiting'}
      aria-hidden
      className="fixed inset-0 z-40"
      initial={{ backgroundColor: PAPER, opacity: 1 }}
      animate={
        !ready ? undefined : reduce ? { opacity: 0 } : { backgroundColor: NIGHT }
      }
      transition={{ duration: reduce ? 0.4 : DIM_MS / 1000, ease: [0.45, 0, 0.55, 1] }}
    >
      {/* The last of the day: a line in ink that fades as the night comes down. */}
      <motion.p
        className="headline absolute inset-x-5 bottom-[14svh] max-w-[12ch] text-[clamp(3rem,11vw,7.5rem)] text-[#15130f] sm:inset-x-8 lg:inset-x-12"
        initial={{ opacity: 1 }}
        animate={ready ? { opacity: 0, y: reduce ? 0 : -8 } : { opacity: 1 }}
        transition={{ duration: reduce ? 0.3 : DIM_MS / 1000, ease: [0.45, 0, 0.55, 1] }}
      >
        {label}
      </motion.p>
    </motion.div>
  )
}
