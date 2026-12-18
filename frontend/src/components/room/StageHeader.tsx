import { motion, useReducedMotion, type Variants } from 'framer-motion'
import type { RoomView } from '../../lib/api'
import { EASE, hostShortName } from './ui'

const NUMERALS = ['I', 'II', 'III', 'IV']

/** Numeral, "STAGE n OF 4", the stage title and the host's intro, rising in one after another. */
export default function StageHeader({ room, compact = false }: { room: RoomView; compact?: boolean }) {
  const reduce = useReducedMotion()
  const stage = room.current_stage
  if (!stage) return null
  const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: reduce ? 0.05 : 0.4, delayChildren: 0.2 } } }
  const rise: Variants = {
    hidden: { opacity: 0, y: reduce ? 0 : 16, filter: reduce ? 'none' : 'blur(6px)' },
    show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: reduce ? 0.3 : 1.2, ease: EASE } },
  }
  return (
    <motion.header variants={stagger} initial="hidden" animate="show">
      <motion.div variants={rise} className="flex items-center gap-4">
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-ember/60 font-display text-[1.1rem] italic text-ember-glow">
          {NUMERALS[room.stage_index] ?? room.stage_index + 1}
        </span>
        <span className="text-[0.68rem] tracking-[0.42em] text-parchment/45">
          STAGE {room.stage_index + 1} OF {room.experience.stages.length}
        </span>
      </motion.div>
      <motion.h1
        variants={rise}
        data-testid="stage-title"
        className={
          compact
            ? 'mt-5 font-display text-[clamp(2rem,8vw,3rem)] font-light leading-[1.05] text-parchment'
            : 'mt-6 font-display text-[clamp(2.4rem,10vw,4.2rem)] font-light leading-[1.02] text-parchment'
        }
      >
        {stage.title}
      </motion.h1>
      <motion.blockquote
        variants={rise}
        className={`max-w-[34rem] border-l border-ember/60 pl-5 font-display italic leading-snug text-parchment/80 ${
          compact ? 'mt-5 text-[1.15rem]' : 'mt-7 text-[1.3rem]'
        }`}
      >
        “{stage.intro}”
        <footer className="mt-2 font-sans text-[0.78rem] not-italic tracking-wide text-parchment/45">
          — {hostShortName(room.experience.host_name)}
        </footer>
      </motion.blockquote>
    </motion.header>
  )
}
