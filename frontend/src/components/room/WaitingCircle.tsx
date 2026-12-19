import { motion, useReducedMotion } from 'framer-motion'
import type { RoomView } from '../../lib/api'
import { EASE } from './ui'

/** Everyone's name; each one lights up the moment they answer. Never shows what they wrote. */
export default function WaitingCircle({
  room,
  busyLabel = 'writing…',
  doneLabel = 'answered',
}: {
  room: RoomView
  busyLabel?: string
  doneLabel?: string
}) {
  const reduce = useReducedMotion()
  const done = new Set(room.submitted)
  const left = room.players.length - done.size
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between">
        <p className="text-[0.68rem] tracking-[0.32em] text-parchment/40">AROUND THE FIRE</p>
        <p className="text-[0.78rem] text-parchment/40" data-testid="answered-count">
          {done.size} of {room.players.length}
        </p>
      </div>
      <ul className="divide-y divide-parchment/8 border-y border-parchment/8">
        {room.players.map((p) => {
          const lit = done.has(p.id)
          return (
            <li key={p.id} data-testid="waiting-player" data-lit={lit} className="flex items-center gap-3 py-3.5">
              <motion.span
                aria-hidden
                animate={{
                  scale: lit ? 1 : 0.7,
                  backgroundColor: lit ? 'rgb(232,147,58)' : 'rgba(239,228,210,0.18)',
                  boxShadow: lit ? '0 0 12px 3px rgba(232,147,58,0.65)' : '0 0 0 0 rgba(232,147,58,0)',
                }}
                transition={{ duration: reduce ? 0.2 : 1.2, ease: EASE }}
                className="h-2 w-2 shrink-0 rounded-full"
              />
              <motion.span
                animate={{ opacity: lit ? 1 : 0.38 }}
                transition={{ duration: reduce ? 0.2 : 1.2, ease: EASE }}
                className="truncate font-display text-[1.35rem] leading-tight text-parchment"
              >
                {p.name}
              </motion.span>
              {p.id === room.you.id && <span className="text-[0.7rem] tracking-[0.2em] text-parchment/40">YOU</span>}
              <span className="ml-auto text-[0.78rem] italic text-parchment/40">{lit ? doneLabel : busyLabel}</span>
            </li>
          )
        })}
      </ul>
      {left > 0 && (
        <motion.p
          animate={{ opacity: reduce ? 0.7 : [0.4, 0.85, 0.4] }}
          transition={reduce ? undefined : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          className="mt-5 font-display text-[1.1rem] italic text-parchment/60"
        >
          Waiting for {left === 1 ? 'one more' : `${left} more`}…
        </motion.p>
      )}
    </div>
  )
}
