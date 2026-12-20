import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { PlayerView } from '../../lib/api'
import { EASE } from './ui'

/** Everyone in the room. New arrivals rise in gently, like a lantern being lit. */
export default function PlayerList({ players, youId }: { players: PlayerView[]; youId: string }) {
  const reduce = useReducedMotion()
  return (
    <ul data-testid="players" className="divide-y divide-line border-y border-line">
      <AnimatePresence initial={false}>
        {players.map((p) => (
          <motion.li
            key={p.id}
            layout
            data-testid="player"
            initial={{ opacity: 0, y: reduce ? 0 : 12, filter: reduce ? 'none' : 'none' }}
            animate={{ opacity: 1, y: 0, filter: 'none' }}
            transition={{ duration: 0.3, ease: EASE }}
            className="flex items-baseline justify-between gap-4 py-3.5"
          >
            <span className="flex min-w-0 items-center gap-3">
              <motion.span
                aria-hidden
                initial={{ scale: reduce ? 1 : 0.2, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.3, ease: EASE, delay: reduce ? 0 : 0.2 }}
                className="h-1.5 w-1.5 shrink-0 translate-y-[-0.15rem] rounded-full bg-fg/70"
              />
              <span className="truncate text-[1.2rem] font-medium tracking-[-0.02em] leading-tight text-fg">{p.name}</span>
              {p.id === youId && <span className="text-[0.7rem] text-fg/40">you</span>}
              {p.is_host && <span className="text-[0.82rem] text-fg-2">host</span>}
            </span>
            <span className="shrink-0 text-right text-[0.95rem] text-fg-2">{p.role}</span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}
