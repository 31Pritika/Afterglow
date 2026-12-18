import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { PlayerView } from '../../lib/api'
import { EASE } from './ui'

/** Everyone in the room. New arrivals rise in gently, like a lantern being lit. */
export default function PlayerList({ players, youId }: { players: PlayerView[]; youId: string }) {
  const reduce = useReducedMotion()
  return (
    <ul data-testid="players" className="divide-y divide-parchment/8 border-y border-parchment/8">
      <AnimatePresence initial={false}>
        {players.map((p) => (
          <motion.li
            key={p.id}
            layout
            data-testid="player"
            initial={{ opacity: 0, y: reduce ? 0 : 12, filter: reduce ? 'none' : 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 1.1, ease: EASE }}
            className="flex items-baseline justify-between gap-4 py-4"
          >
            <span className="flex min-w-0 items-center gap-3">
              <motion.span
                aria-hidden
                initial={{ scale: reduce ? 1 : 0.2, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 1.4, ease: EASE, delay: reduce ? 0 : 0.2 }}
                className="h-1.5 w-1.5 shrink-0 translate-y-[-0.15rem] rounded-full bg-ember shadow-[0_0_10px_2px_rgba(232,147,58,0.6)]"
              />
              <span className="truncate font-display text-[1.45rem] leading-tight text-parchment">{p.name}</span>
              {p.id === youId && <span className="text-[0.7rem] tracking-[0.2em] text-parchment/40">YOU</span>}
              {p.is_host && <span className="text-[0.7rem] tracking-[0.2em] text-ember-glow/70">HOST</span>}
            </span>
            <span className="shrink-0 text-right font-display text-[1.02rem] italic text-parchment-dim">{p.role}</span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}
