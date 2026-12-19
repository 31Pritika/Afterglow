import { motion, useReducedMotion } from 'framer-motion'
import type { RoomView } from '../../lib/api'
import WaitingCircle from './WaitingCircle'
import { EASE } from './ui'

/** After answering: what you wrote, quietly, and who is still writing. */
export default function Sealed({ room, title, text, testId }: { room: RoomView; title: string; text: string; testId: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      data-testid={testId}
      initial={{ opacity: 0, y: reduce ? 0 : 10 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 1, ease: EASE } }}
      className="mt-12"
    >
      <p className="font-display text-[1.7rem] font-light leading-snug text-parchment">{title}</p>
      <p className="mt-3 border-l border-parchment/15 pl-4 font-display text-[1.1rem] italic leading-snug text-parchment/55">
        “{text}”
      </p>
      <div className="mt-10">
        <WaitingCircle room={room} />
      </div>
    </motion.div>
  )
}
