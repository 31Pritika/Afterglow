import { motion, useReducedMotion, type Variants } from 'framer-motion'
import type { RoomView } from '../../lib/api'
import { EASE, hostShortName } from './ui'

const NUMERALS = ['I', 'II', 'III', 'IV']

/** The opening of a stage: numeral, title and the host's intro. Gameplay arrives in Phase 5. */
export default function StageOpening({ room }: { room: RoomView }) {
  const reduce = useReducedMotion()
  const stage = room.current_stage
  if (!stage) return null
  const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: reduce ? 0.05 : 0.5, delayChildren: 0.3 } } }
  const rise: Variants = {
    hidden: { opacity: 0, y: reduce ? 0 : 16, filter: reduce ? 'none' : 'blur(6px)' },
    show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: reduce ? 0.3 : 1.3, ease: EASE } },
  }
  return (
    <motion.section
      key={room.stage_index}
      data-testid="stage-opening"
      variants={stagger}
      initial="hidden"
      animate="show"
      className="flex min-h-[calc(100svh-5rem)] flex-col justify-center pb-16"
    >
      <motion.span
        variants={rise}
        className="flex h-12 w-12 items-center justify-center rounded-full border border-ember/60 font-display text-[1.3rem] italic text-ember-glow"
      >
        {NUMERALS[room.stage_index] ?? room.stage_index + 1}
      </motion.span>
      <motion.p variants={rise} className="mt-8 text-[0.68rem] tracking-[0.42em] text-parchment/45">
        STAGE {room.stage_index + 1} OF {room.experience.stages.length}
      </motion.p>
      <motion.h1
        variants={rise}
        data-testid="stage-title"
        className="mt-4 font-display text-[clamp(2.6rem,11vw,4.6rem)] font-light leading-[1.02] text-parchment"
      >
        {stage.title}
      </motion.h1>
      <motion.blockquote
        variants={rise}
        className="mt-8 max-w-[34rem] border-l border-ember/60 pl-5 font-display text-[1.35rem] italic leading-snug text-parchment/80"
      >
        “{stage.intro}”
        <footer className="mt-3 font-sans text-[0.8rem] not-italic tracking-wide text-parchment/45">
          — {hostShortName(room.experience.host_name)}
        </footer>
      </motion.blockquote>
      <motion.p variants={rise} className="mt-10 text-[0.85rem] text-parchment-dim">
        You are {room.you.role.name}. The stage opens fully in the next chapter.
      </motion.p>
    </motion.section>
  )
}
