import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { dusk } from '../../lib/sound'
import { skyBus } from '../../sky/bus'
import { RoomHorizon } from '../scene/DuskScene'

const CREAM = '#fbf3e8'
// The sunset, top band first: cream daylight → apricot → dusty rose → plum → night.
const SUNSET = [CREAM, '#f6b98a', '#d98c8f', '#4b2a4a', '#1e1a33']
const BANDS = 5
const DIM_MS = 800 // the sun goes down
const IGNITE_MS = 750 // lanterns start lighting, one by one, just before the dim ends
const DONE_MS = 1250 // the room's words come in
const WINDOWS = 28 // rooftop windows that switch on during the dim

/**
 * The signature moment: opening (or joining) a room. A sunset: the sky comes down in solid
 * bands, apricot → rose → plum → night, the rooftop windows switch on one by one, then the
 * lanterns light. The rooftops are the room's own, so the handover has no seam.
 * Reduced motion: a plain crossfade. Waits for `ready` (the first room view) so there is a sky to light.
 */
export default function Dusk({ ready, label, onDone }: { ready: boolean; label: string; onDone: () => void }) {
  const reduce = useReducedMotion()
  const [dimmed, setDimmed] = useState(false)
  const [lit, setLit] = useState(0)

  useEffect(() => {
    if (!ready) return
    dusk()
    const timers = reduce
      ? [setTimeout(() => skyBus.emit({ type: 'ignite' }), 0), setTimeout(onDone, 400)]
      : [
          setTimeout(() => skyBus.emit({ type: 'ignite' }), IGNITE_MS),
          setTimeout(() => setDimmed(true), DIM_MS),
          setTimeout(onDone, DONE_MS),
          // windows switch on one by one through the second half of the sunset
          ...Array.from({ length: WINDOWS }, (_, i) => setTimeout(() => setLit(i + 1), 360 + (i * (DIM_MS - 400)) / WINDOWS)),
        ]
    return () => timers.forEach(clearTimeout)
  }, [ready, reduce, onDone])

  if (dimmed) return null
  const ease = [0.45, 0, 0.55, 1] as const
  return (
    <motion.div
      data-testid="dusk"
      data-no-spark
      data-state={ready ? 'dimming' : 'waiting'}
      aria-hidden
      className="fixed inset-0 z-40 overflow-hidden"
      style={{ backgroundColor: CREAM }}
      initial={{ opacity: 1 }}
      animate={ready && reduce ? { opacity: 0 } : undefined}
      transition={{ duration: 0.4 }}
    >
      {!reduce &&
        Array.from({ length: BANDS }, (_, i) => (
          <motion.div
            key={i}
            className="absolute inset-x-0"
            style={{ top: `${(i * 100) / BANDS}%`, height: `${100 / BANDS + 0.5}%`, backgroundColor: CREAM }}
            animate={ready ? { backgroundColor: SUNSET } : undefined}
            // the top band goes first, the horizon holds the light longest
            transition={{ duration: (DIM_MS - 260) / 1000, delay: i * 0.05, ease, times: [0, 0.2, 0.45, 0.75, 1] }}
          />
        ))}
      {!reduce && (
        <motion.div
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={ready ? { opacity: 1 } : undefined}
          transition={{ duration: 0.2, ease }}
        >
          <RoomHorizon lit={lit} />
        </motion.div>
      )}
      {/* The last of the day: a line in ink that fades as the sun goes down. */}
      <motion.p
        className="headline absolute inset-x-5 bottom-[18svh] max-w-[12ch] text-[clamp(2.8rem,10vw,7rem)] text-ink sm:inset-x-8 lg:inset-x-12"
        initial={{ opacity: 1 }}
        animate={ready ? { opacity: 0, y: reduce ? 0 : -8 } : { opacity: 1 }}
        transition={{ duration: reduce ? 0.3 : 0.45, ease }}
      >
        {label}
      </motion.p>
    </motion.div>
  )
}
