import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react'

const EXAMPLES = [
  "New Year's Eve with my family, 4 of us in 3 cities, about 40 minutes",
  'Christmas night with old college friends, scattered across three time zones',
  'A quiet winter evening with my partner, 2,000 km apart',
  'The last night of the year with my flatmates. One in Berlin, two in Pune',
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
      <p aria-hidden className="text-[0.82rem] text-fg-2">Your evening, in one sentence</p>
      <div className="relative mt-3">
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
          className="relative z-10 block min-h-[4.5rem] w-full resize-none bg-transparent pb-4 text-[1.3rem] leading-[1.35] tracking-[-0.015em] text-fg caret-accent outline-none sm:text-[1.5rem]"
        />
        {!value && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 text-[1.3rem] leading-[1.35] tracking-[-0.015em] text-fg/30 sm:text-[1.5rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={idx}
                className="block"
                initial={{ opacity: 0, y: reduce ? 0 : 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduce ? 0 : -6 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              >
                {EXAMPLES[idx]}
              </motion.span>
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* hairline underline that inks in on focus */}
      <div className="relative h-px w-full bg-line">
        <motion.div
          className="absolute inset-0 origin-left bg-fg"
          initial={false}
          animate={{ scaleX: focused ? 1 : 0, opacity: focused ? 1 : 0 }}
          transition={{ duration: reduce ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
    </div>
  )
})

export default PromptBox
