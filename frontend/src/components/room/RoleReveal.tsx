import { motion, useReducedMotion } from 'framer-motion'
import { useEffect } from 'react'
import type { Role } from '../../lib/api'
import { EASE } from './ui'

const HOLD_MS = 4200

/** A short, dramatic reveal of the player's role. Calls onDone when it has finished. */
export default function RoleReveal({ role, onDone }: { role: Role; onDone: () => void }) {
  const reduce = useReducedMotion()
  useEffect(() => {
    const t = setTimeout(onDone, reduce ? 1800 : HOLD_MS)
    return () => clearTimeout(t)
  }, [onDone, reduce])

  const d = (s: number) => (reduce ? 0 : s)
  return (
    <motion.section
      data-testid="role-reveal"
      exit={{ opacity: 0, filter: reduce ? 'none' : 'blur(6px)', transition: { duration: 0.8 } }}
      className="flex min-h-[calc(100svh-5rem)] flex-col items-center justify-center pb-16 text-center"
      onClick={onDone}
    >
      <motion.span
        aria-hidden
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 1.2, ease: EASE }}
        className="h-2 w-2 rounded-full bg-ember shadow-[0_0_30px_8px_rgba(232,147,58,0.55)]"
      />
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 1, delay: d(0.5) }}
        className="mt-10 text-[0.7rem] tracking-[0.5em] text-parchment/50"
      >
        TONIGHT YOU ARE
      </motion.p>
      <motion.h1
        initial={{ opacity: 0, y: reduce ? 0 : 14, filter: reduce ? 'none' : 'blur(10px)', letterSpacing: reduce ? '0' : '0.08em' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)', letterSpacing: '0em' }}
        transition={{ duration: 1.6, delay: d(1.1), ease: EASE }}
        className="mt-5 font-display text-[clamp(2.6rem,12vw,4.8rem)] font-light leading-[1.02] text-ember-glow [text-shadow:0_0_50px_rgba(232,147,58,0.3)]"
      >
        {role.name}
      </motion.h1>
      <motion.p
        initial={{ opacity: 0, y: reduce ? 0 : 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1.2, delay: d(2.2), ease: EASE }}
        className="mt-6 max-w-[26rem] font-display text-[1.2rem] italic leading-snug text-parchment/80"
      >
        {role.description}
      </motion.p>
    </motion.section>
  )
}
