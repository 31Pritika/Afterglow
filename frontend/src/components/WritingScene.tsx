import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'

const EASE = [0.22, 1, 0.36, 1] as const

type Props = { lines: string[]; eyebrow?: string; testId?: string }

/** The host is "writing": lines appear one by one under a slowly drawing ember rule. */
export default function WritingScene({ lines, eyebrow = 'THE HOST IS WRITING', testId = 'writing' }: Props) {
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(1)

  useEffect(() => {
    if (shown >= lines.length) return
    const t = setTimeout(() => setShown((n) => n + 1), reduce ? 500 : 1500)
    return () => clearTimeout(t)
  }, [shown, lines.length, reduce])

  return (
    <motion.section
      data-testid={testId}
      aria-live="polite"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.6 } }}
      transition={{ duration: 1 }}
      className="flex min-h-[70svh] flex-col justify-center"
    >
      <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">{eyebrow}</p>

      <div className="relative mt-6 h-px w-full bg-parchment/10">
        <motion.div
          className="absolute inset-y-0 left-0 bg-linear-to-r from-ember/0 via-ember to-ember-glow"
          initial={{ width: '0%' }}
          animate={{ width: '100%' }}
          transition={{ duration: reduce ? 0.5 : 9, ease: 'easeOut' }}
        />
      </div>

      <ul className="mt-10 space-y-4">
        {lines.slice(0, shown).map((line, i) => (
          <motion.li
            key={line}
            initial={{ opacity: 0, y: reduce ? 0 : 8, filter: reduce ? 'none' : 'blur(4px)' }}
            animate={{
              opacity: i === shown - 1 ? 1 : 0.32,
              y: 0,
              filter: 'blur(0px)',
            }}
            transition={{ duration: 1.1, ease: EASE }}
            className="font-display text-[1.45rem] font-light italic leading-snug text-parchment sm:text-[1.8rem]"
          >
            {line}
          </motion.li>
        ))}
      </ul>
    </motion.section>
  )
}
