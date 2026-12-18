import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react'

const EXAMPLES = [
  "New Year's Eve with my family — 4 of us in 3 cities, about 40 minutes",
  'Christmas night with old college friends, scattered across three time zones',
  'A quiet winter evening with my partner, 2,000 km apart',
  'The last night of the year with my flatmates — one in Berlin, two in Pune',
]

type Props = {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
}

const PromptBox = forwardRef<HTMLTextAreaElement, Props>(function PromptBox(
  { value, onChange, onSubmit },
  forwardedRef,
) {
  const reduce = useReducedMotion()
  const [focused, setFocused] = useState(false)
  const [idx, setIdx] = useState(0)
  const innerRef = useRef<HTMLTextAreaElement | null>(null)

  // Slowly cycle the placeholder while empty.
  useEffect(() => {
    if (reduce || value) return
    const t = setInterval(() => setIdx((i) => (i + 1) % EXAMPLES.length), 4500)
    return () => clearInterval(t)
  }, [reduce, value])

  // Autofocus on desktop only — on touch devices it would pop the keyboard.
  useEffect(() => {
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      innerRef.current?.focus({ preventScroll: true })
    }
  }, [])

  // Auto-grow.
  useLayoutEffect(() => {
    const el = innerRef.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }, [value])

  return (
    <div className="relative">
      <div className="relative">
        <textarea
          ref={(el) => {
            innerRef.current = el
            if (typeof forwardedRef === 'function') forwardedRef(el)
            else if (forwardedRef) forwardedRef.current = el
          }}
          aria-label="Describe the moment you want to experience"
          rows={2}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              onSubmit()
            }
          }}
          className="relative z-10 block min-h-[5.5rem] w-full resize-none bg-transparent pb-4 font-display text-[1.45rem] leading-snug text-parchment caret-ember outline-none sm:text-[1.75rem]"
        />
        {!value && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 font-display text-[1.45rem] italic leading-snug text-parchment/20 sm:text-[1.75rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={idx}
                className="block"
                initial={{ opacity: 0, y: reduce ? 0 : 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduce ? 0 : -6 }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              >
                {EXAMPLES[idx]}
              </motion.span>
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* hairline underline that warms on focus */}
      <div className="relative h-px w-full bg-parchment/20">
        <motion.div
          className="absolute inset-0 origin-center bg-ember"
          initial={false}
          animate={{ scaleX: focused ? 1 : 0, opacity: focused ? 1 : 0 }}
          transition={{ duration: reduce ? 0 : 0.7, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-x-[10%] -bottom-6 h-12 rounded-[50%] bg-ember/25 blur-2xl"
        initial={false}
        animate={{ opacity: focused ? 1 : 0 }}
        transition={{ duration: reduce ? 0 : 0.8 }}
      />
    </div>
  )
})

export default PromptBox
