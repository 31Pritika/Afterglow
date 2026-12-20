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
        <p className="text-[0.82rem] text-fg-2">Who’s here</p>
        <p className="text-[0.82rem] text-fg-2" data-testid="answered-count">
          {done.size} of {room.players.length}
        </p>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {room.players.map((p) => {
          const lit = done.has(p.id)
          return (
            <li key={p.id} data-testid="waiting-player" data-lit={lit} className="flex items-center gap-3 py-3.5">
              <motion.span
                aria-hidden
                animate={{ opacity: lit ? 1 : 0.2 }}
                transition={{ duration: reduce ? 0.2 : 0.3, ease: EASE }}
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-fg"
              />
              <motion.span
                animate={{ opacity: lit ? 1 : 0.38 }}
                transition={{ duration: reduce ? 0.2 : 0.3, ease: EASE }}
                className="truncate text-[1.15rem] font-medium tracking-[-0.02em] leading-tight text-fg"
              >
                {p.name}
              </motion.span>
              {p.id === room.you.id && <span className="text-[0.7rem] text-fg/40">you</span>}
              <span className="ml-auto text-[0.82rem] text-fg-2">{lit ? doneLabel : busyLabel}</span>
            </li>
          )
        })}
      </ul>
      {left > 0 && (
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="mt-4 text-[1rem] text-fg-2"
        >
          Waiting for {left === 1 ? 'one more' : `${left} more`}…
        </motion.p>
      )}
    </div>
  )
}
