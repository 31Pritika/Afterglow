import { motion, useReducedMotion } from 'framer-motion'
import type { RoomView } from '../../lib/api'
import StageHeader from './StageHeader'
import { EASE } from './ui'

/** A stage that isn't playable yet: its opening, and a quiet promise. Phase 6 replaces this. */
export default function StageOpening({ room }: { room: RoomView }) {
  const reduce = useReducedMotion()
  return (
    <motion.section
      data-testid="stage-opening"
      exit={{ opacity: 0, transition: { duration: 0.5 } }}
      className="flex min-h-[calc(100svh-5rem)] flex-col justify-center pb-16"
    >
      <StageHeader room={room} />
      <motion.p
        data-testid="twist-coming"
        initial={{ opacity: 0 }}
        animate={{ opacity: reduce ? 0.85 : [0, 1, 0.6, 1] }}
        transition={{ duration: reduce ? 0.3 : 3, delay: reduce ? 0 : 2, ease: EASE }}
        className="mt-12 font-display text-[1.5rem] font-light italic text-ember-glow/90"
      >
        The {room.current_stage?.kind ?? 'next stage'} is coming…
      </motion.p>
      <p className="mt-3 text-[0.85rem] text-parchment-dim">You are {room.you.role.name}. Keep your phone close.</p>
    </motion.section>
  )
}
