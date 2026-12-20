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
      animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE } }}
      className="mt-12"
    >
      <p className="text-[1.7rem] leading-snug text-fg">{title}</p>
      <p className="mt-3 border-l border-fg/15 pl-4 text-[1.1rem] leading-snug text-fg/55">
        “{text}”
      </p>
      <div className="mt-10">
        <WaitingCircle room={room} />
      </div>
    </motion.div>
  )
}
