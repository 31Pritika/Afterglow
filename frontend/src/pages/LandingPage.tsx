import { motion, useReducedMotion, type Variants } from 'framer-motion'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Atmosphere from '../components/Atmosphere'
import PromptBox from '../components/PromptBox'

const CHIPS = [
  {
    label: "Family across cities, New Year's Eve",
    text: "New Year's Eve with my family — 4 of us in 3 cities, about 40 minutes",
  },
  {
    label: 'College friends, Christmas night',
    text: 'Christmas night with my college friends who moved away — 5 of us, about an hour',
  },
  {
    label: 'Long-distance winter evening',
    text: 'A long-distance winter evening with my partner — just the two of us, 30 minutes',
  },
]

const EASE = [0.22, 1, 0.36, 1] as const

export default function LandingPage() {
  const reduce = useReducedMotion()
  const navigate = useNavigate()
  const [prompt, setPrompt] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const canSubmit = prompt.trim().length > 0

  const submit = () => {
    if (!canSubmit) return
    navigate('/create', { state: { prompt: prompt.trim() } })
  }

  const container: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduce ? 0.05 : 0.14, delayChildren: 0.2 } },
  }
  const item: Variants = {
    hidden: { opacity: 0, y: reduce ? 0 : 14 },
    show: { opacity: 1, y: 0, transition: { duration: reduce ? 0.3 : 1, ease: EASE } },
  }

  return (
    <>
      <Atmosphere />
      <main className="relative z-10">
        {/* ——— Hero ——— */}
        <motion.section
          variants={container}
          initial="hidden"
          animate="show"
          className="mx-auto flex min-h-[100svh] w-full max-w-[42rem] flex-col justify-center px-6 pb-24 pt-16 sm:px-8"
        >
          <motion.div variants={item} className="flex items-center gap-3">
            <span className="h-1.5 w-1.5 rounded-full bg-ember shadow-[0_0_12px_2px_rgba(232,147,58,0.7)]" />
            <span className="text-[0.72rem] font-medium tracking-[0.42em] text-parchment/85">
              AFTERGLOW
            </span>
          </motion.div>

          <motion.p
            variants={item}
            className="mt-5 font-display text-lg italic font-light text-ember-glow/80 sm:text-xl"
          >
            Experiences worth remembering.
          </motion.p>

          <motion.h1
            variants={item}
            className="mt-6 font-display text-[clamp(2.6rem,9vw,4.6rem)] font-light leading-[1.02] tracking-[-0.01em] text-parchment"
          >
            What would you like to experience <em className="font-normal text-ember-glow">tonight?</em>
          </motion.h1>

          <motion.div variants={item} className="mt-10 sm:mt-12">
            <PromptBox ref={inputRef} value={prompt} onChange={setPrompt} onSubmit={submit} />
          </motion.div>

          <motion.div variants={item} className="mt-6 flex flex-wrap gap-2.5">
            {CHIPS.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => {
                  setPrompt(c.text)
                  inputRef.current?.focus()
                }}
                className="rounded-full border border-parchment/15 px-4 py-2 text-[0.82rem] text-parchment/70 transition-colors duration-300 hover:border-ember/60 hover:text-parchment focus-visible:border-ember focus-visible:text-parchment focus-visible:outline-none active:bg-ember/10"
              >
                {c.label}
              </button>
            ))}
          </motion.div>

          <motion.div variants={item} className="mt-10 flex items-center gap-5">
            <button
              type="button"
              onClick={submit}
              disabled={!canSubmit}
              className="group relative inline-flex items-center gap-3 rounded-full bg-ember px-7 py-3.5 text-[0.95rem] font-medium text-ink shadow-[0_8px_40px_-8px_rgba(232,147,58,0.55)] transition-all duration-500 ease-glow hover:bg-ember-glow hover:shadow-[0_10px_50px_-6px_rgba(232,147,58,0.75)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ember-glow disabled:cursor-not-allowed disabled:bg-parchment/10 disabled:text-parchment/35 disabled:shadow-none"
            >
              Create the experience
              <span aria-hidden className="transition-transform duration-500 ease-glow group-enabled:group-hover:translate-x-1">
                →
              </span>
            </button>
            <span className="hidden text-xs tracking-wide text-parchment/35 sm:inline">
              Ctrl / ⌘ + Enter
            </span>
          </motion.div>
        </motion.section>
      </main>
    </>
  )
}
