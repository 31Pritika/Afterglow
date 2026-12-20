import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'

const EASE = [0.22, 1, 0.36, 1] as const

type Props = { lines: string[]; eyebrow?: string; testId?: string }

/** The host is "writing": lines appear one by one under a slowly drawing hairline. */
export default function WritingScene({ lines, eyebrow = 'The host is writing', testId = 'writing' }: Props) {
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
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
      transition={{ duration: 0.3 }}
      className="flex min-h-[70svh] flex-col justify-center md:w-3/4 lg:w-2/3"
    >
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-[0.88rem] text-fg-2">{eyebrow}</p>
        <p className="text-[0.88rem] text-fg-2 [font-variant-numeric:tabular-nums]">
          {String(shown).padStart(2, '0')} / {String(lines.length).padStart(2, '0')}
        </p>
      </div>

      <div className="relative mt-4 h-px w-full bg-line">
        <motion.div
          className="absolute inset-y-0 left-0 bg-fg"
          initial={{ width: '0%' }}
          animate={{ width: '100%' }}
          transition={{ duration: reduce ? 0.5 : 9, ease: 'easeOut' }}
        />
      </div>

      <ul className="mt-10 space-y-3">
        {lines.slice(0, shown).map((line, i) => (
          <motion.li
            key={line}
            initial={{ opacity: 0, y: reduce ? 0 : 6 }}
            animate={{ opacity: i === shown - 1 ? 1 : 0.3, y: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            className="text-[clamp(1.5rem,4.6vw,2.3rem)] font-medium leading-[1.12] tracking-[-0.03em] text-fg"
          >
            {line}
          </motion.li>
        ))}
      </ul>
    </motion.section>
  )
}
