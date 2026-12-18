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

const STEPS = [
  {
    numeral: 'I',
    title: 'Tell us the moment',
    body: 'One sentence: the occasion, who’s coming, how long you have.',
  },
  {
    numeral: 'II',
    title: 'AFTERGLOW writes it',
    body: 'An original experience for your group — a story, roles, four stages and a finale.',
  },
  {
    numeral: 'III',
    title: 'Play it together',
    body: 'Everyone joins from their phone, wherever they are, and the night unfolds.',
  },
]

const EASE =[0.22, 1, 0.36, 1] as const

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
          className="mx-auto flex min-h-[100svh] w-full max-w-[42rem] flex-col justify-center px-6 pb-24 pt-16 sm:px-8 lg:max-w-[48rem]"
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

          <motion.p
            variants={item}
            className="mt-5 max-w-[32rem] text-[0.95rem] leading-relaxed text-parchment-dim sm:text-base"
          >
            Describe the moment. AFTERGLOW writes an experience your whole group plays together —
            from anywhere.
          </motion.p>

          <motion.div variants={item} className="mt-10 sm:mt-12">
            <PromptBox ref={inputRef} value={prompt} onChange={setPrompt} onSubmit={submit} />
          </motion.div>

          <motion.div variants={item} className="mt-6 flex flex-wrap gap-2.5 lg:flex-nowrap lg:gap-2">
            {CHIPS.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => {
                  setPrompt(c.text)
                  inputRef.current?.focus()
                }}
                className="shrink-0 whitespace-nowrap rounded-full border border-parchment/15 px-4 py-2 text-[0.82rem] lg:px-3.5 lg:text-[0.8rem] text-parchment/70 transition-colors duration-300 hover:border-ember/60 hover:text-parchment focus-visible:border-ember focus-visible:text-parchment focus-visible:outline-none active:bg-ember/10"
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
              className="group relative inline-flex items-center gap-3 rounded-full border border-ember bg-ember px-7 py-3.5 text-[0.95rem] font-medium text-ink shadow-[0_8px_40px_-8px_rgba(232,147,58,0.6)] transition-all duration-700 ease-glow enabled:hover:border-ember-glow enabled:hover:bg-ember-glow enabled:hover:shadow-[0_10px_50px_-6px_rgba(232,147,58,0.8)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ember-glow disabled:cursor-not-allowed disabled:border-ember/45 disabled:bg-transparent disabled:text-ember-glow/45 disabled:shadow-[0_0_0_0_rgba(232,147,58,0)]"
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

        {/* scroll cue */}
        <motion.a
          href="#how"
          aria-label="How it works"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 2, duration: 1.2 }}
          className="absolute left-1/2 top-[calc(100svh-4.5rem)] flex -translate-x-1/2 flex-col items-center p-3"
        >
          <motion.span
            className="block h-10 w-px bg-linear-to-b from-ember/70 to-transparent"
            animate={reduce ? undefined : { scaleY: [0.4, 1, 0.4], opacity: [0.4, 1, 0.4] }}
            style={{ originY: 0 }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          />
        </motion.a>

        {/* ——— How it works ——— */}
        <section id="how" className="mx-auto w-full max-w-[68rem] px-6 pb-36 pt-20 sm:px-8 sm:pt-28">
          <motion.p
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true, margin: '-15%' }}
            transition={{ duration: 1 }}
            className="text-center text-[0.68rem] tracking-[0.42em] text-parchment/45"
          >
            HOW IT WORKS
          </motion.p>

          <ol className="relative mt-14 flex flex-col gap-12 md:flex-row md:gap-0">
            {STEPS.map((s, i) => (
              <motion.li
                key={s.numeral}
                initial={{ opacity: 0, y: reduce ? 0 : 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-15%' }}
                transition={{ duration: 1, delay: reduce ? 0 : i * 0.22, ease: EASE }}
                className="relative flex flex-1 gap-6 md:flex-col md:items-center md:gap-5 md:px-8 md:text-center"
              >
                {/* numeral + connecting hairline */}
                <div className="relative flex w-10 shrink-0 flex-col items-center md:w-full md:flex-row md:justify-center">
                  <span className="font-display text-3xl font-light italic text-ember-glow sm:text-4xl">
                    {s.numeral}
                  </span>
                  {i < STEPS.length - 1 && (
                    <>
                      {/* vertical on phone */}
                      <span aria-hidden className="absolute left-1/2 top-12 h-[calc(100%+1.5rem)] w-px -translate-x-1/2 bg-linear-to-b from-ember/50 to-ember/0 md:hidden" />
                      {/* horizontal on desktop */}
                      <span aria-hidden className="absolute left-[calc(50%+2.5rem)] top-1/2 hidden h-px w-[calc(100%-5rem+4rem)] bg-linear-to-r from-ember/50 to-ember/0 md:block" />
                    </>
                  )}
                </div>
                <div className="min-w-0 pt-1 md:pt-0">
                  <h3 className="font-display text-2xl leading-tight text-parchment sm:text-[1.7rem]">
                    {s.title}
                  </h3>
                  <p className="mt-2 text-[0.92rem] leading-relaxed text-parchment-dim md:mx-auto md:max-w-[17rem]">
                    {s.body}
                  </p>
                </div>
              </motion.li>
            ))}
          </ol>

          <motion.p
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true, margin: '-10%' }}
            transition={{ duration: 1.2, delay: reduce ? 0 : 0.6 }}
            className="mx-auto mt-20 max-w-[34rem] text-center font-display text-xl italic font-light leading-snug text-parchment/75 sm:text-2xl"
          >
            Not a list of suggestions — one complete experience, written for your people, played
            together tonight.
          </motion.p>
        </section>
      </main>
    </>
  )
}
