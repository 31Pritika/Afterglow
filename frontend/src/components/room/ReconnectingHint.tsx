import { AnimatePresence, motion } from 'framer-motion'

/** A quiet line when polling fails; the last good view stays on screen. */
export default function ReconnectingHint({ show }: { show: boolean }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.p
          role="status"
          data-testid="reconnecting"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8 }}
          className="fixed inset-x-0 bottom-5 z-20 text-center font-display text-[0.95rem] italic text-parchment/50"
        >
          Finding the room again…
        </motion.p>
      )}
    </AnimatePresence>
  )
}
