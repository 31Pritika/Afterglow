import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import Wordmark, { FRAME } from '../components/day/Wordmark'
import { EMBER_BUTTON, QUIET_BUTTON } from '../components/room/ui'
import ExperienceReveal from '../components/ExperienceReveal'
import SortingPreview from '../components/sorting/SortingPreview'
import OfflineLabel from '../components/OfflineLabel'
import WritingScene from '../components/WritingScene'
import { useTheme } from '../lib/theme'
import {
  createExperience,
  parseMinutes,
  readContext,
  type Context,
  type ContextResponse,
  type ExperiencePackage,
} from '../lib/api'

const EASE = [0.22, 1, 0.36, 1] as const
const MIN_READING_MS = 1400
const MIN_WRITING_MS = 4200

type Phase =
  | { name: 'reading' }
  | { name: 'understood' }
  | { name: 'writing' }
  | { name: 'reveal'; pkg: ExperiencePackage }
  | { name: 'error'; message: string; retry: 'read' | 'write' }

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Hold a result until at least `ms` has passed, so quiet states never flash by. */
async function atLeast<T>(ms: number, p: Promise<T>): Promise<T> {
  const [value] = await Promise.all([p, wait(ms)])
  return value
}

function chipsFor(c: Context): string[] {
  const chips = [c.occasion, c.group]
  if (c.participants) chips.push(`${c.participants} people`)
  const cities = c.notes.find((n) => /\bcit(y|ies)\b/i.test(n))
  if (cities) chips.push(cities)
  else if (c.remote) chips.push('far apart')
  if (c.duration_minutes) chips.push(c.duration_minutes >= 60 && c.duration_minutes % 60 === 0
    ? `${c.duration_minutes / 60} hour${c.duration_minutes > 60 ? 's' : ''}`
    : `${c.duration_minutes} min`)
  if (c.tone && c.tone.toLowerCase() !== 'warm') chips.push(c.tone)
  return chips
}

/** The lines shown while the experience itself is being written on /create. */
function creationLines(c: Context) {
  return [
    'Lighting the lanterns',
    `Listening for what ${c.occasion} means to your ${c.group}`,
    c.remote ? 'Drawing one thread between every city' : 'Pulling the chairs a little closer',
    'Choosing a voice for your host',
    'Mixing four lantern colours',
    'Asking the questions worth talking about',
  ]
}

export default function CreatePage() {
  useTheme('day')
  const reduce = useReducedMotion()
  const prompt = (useLocation().state as { prompt?: string } | null)?.prompt
  const [phase, setPhase] = useState<Phase>({ name: 'reading' })
  const [understood, setUnderstood] = useState<ContextResponse | null>(null)
  const [answered, setAnswered] = useState(false)
  const started = useRef(false)

  const read = useCallback(() => {
    if (!prompt) return
    setPhase({ name: 'reading' })
    atLeast(MIN_READING_MS, readContext(prompt))
      .then((res) => {
        setUnderstood(res)
        setPhase({ name: 'understood' })
      })
      .catch((e: Error) => setPhase({ name: 'error', message: e.message, retry: 'read' }))
  }, [prompt])

  useEffect(() => {
    if (started.current) return // StrictMode runs effects twice in dev
    started.current = true
    read()
  }, [read])

  const write = useCallback(() => {
    if (!understood) return
    setPhase({ name: 'writing' })
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
    atLeast(MIN_WRITING_MS, createExperience(understood.context))
      .then((pkg) => {
        setPhase({ name: 'reveal', pkg })
        window.scrollTo({ top: 0 })
      })
      .catch((e: Error) => setPhase({ name: 'error', message: e.message, retry: 'write' }))
  }, [understood, reduce])

  if (!prompt) return <Navigate to="/" replace />

  const answer = (option: string) => {
    if (!understood?.follow_up) return
    const value = parseMinutes(option)
    if (value === null) return
    setUnderstood({
      ...understood,
      context: { ...understood.context, [understood.follow_up.field]: value },
    })
    setAnswered(true)
  }

  const followUp = understood?.follow_up && !answered ? understood.follow_up : null
  const showPrompt = phase.name === 'reading' || phase.name === 'understood' || phase.name === 'error'

  return (
    <div className="min-h-[100svh] bg-bg text-fg">
      <header className={`${FRAME} flex items-center justify-between py-5 sm:py-7`}>
        <Wordmark />
        {showPrompt && (
          <Link to="/" className="text-[0.88rem] text-fg-2 transition-colors duration-200 hover:text-fg">
            Start over
          </Link>
        )}
      </header>
      <main className={`${FRAME} border-t border-line`}>
        <AnimatePresence mode="wait">
          {showPrompt && (
            <motion.section
              key="intake"
              exit={{ opacity: 0, transition: { duration: 0.25 } }}
              className="flex min-h-[calc(100svh-6rem)] flex-col justify-center pb-20 pt-10 md:w-3/4 lg:w-2/3"
            >
              <p className="text-[0.88rem] text-fg-2">Your evening</p>
              <motion.blockquote
                data-testid="create-prompt"
                initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: EASE }}
                className="mt-4 text-[clamp(1.9rem,5.4vw,3.2rem)] font-medium leading-[1.08] tracking-[-0.035em] text-fg"
              >
                {prompt}
              </motion.blockquote>

              <div className="mt-12 min-h-[12rem] border-t border-line pt-6">
                <AnimatePresence mode="wait">
                  {phase.name === 'reading' && (
                    <motion.p
                      key="reading"
                      data-testid="reading"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0, transition: { duration: 0.2 } }}
                      transition={{ duration: 0.3 }}
                      className="flex items-center gap-3 text-[1rem] text-fg-2"
                    >
                      <Dots />
                      Reading your evening
                    </motion.p>
                  )}

                  {phase.name === 'understood' && understood && (
                    <motion.div key="understood" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                        <p className="text-[0.88rem] text-fg-2">What I heard</p>
                        {understood.source === 'fallback' && <OfflineLabel />}
                      </div>
                      <ul data-testid="understood" className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[1.2rem] tracking-[-0.01em] text-fg sm:text-[1.35rem]">
                        {chipsFor(understood.context).map((chip, i, arr) => (
                          <motion.li
                            key={chip}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.25, delay: reduce ? 0 : i * 0.06 }}
                            className="whitespace-nowrap"
                          >
                            {chip}
                            {/* trailing slash, so a wrapped line never starts with one */}
                            {i < arr.length - 1 && <span aria-hidden className="pl-2 text-fg/25">/</span>}
                          </motion.li>
                        ))}
                      </ul>

                      <AnimatePresence mode="wait">
                        {followUp ? (
                          <motion.div
                            key="followup"
                            data-testid="follow-up"
                            initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, transition: { duration: 0.2 } }}
                            transition={{ duration: 0.3, delay: reduce ? 0 : 0.3, ease: EASE }}
                            className="mt-12"
                          >
                            <p className="text-[1.5rem] font-medium leading-[1.15] tracking-[-0.025em] text-fg sm:text-[1.75rem]">
                              {followUp.question}
                            </p>
                            <ul className="mt-5 max-w-[28rem] border-t border-line">
                              {followUp.options.map((o) => (
                                <li key={o} className="border-b border-line">
                                  <button
                                    type="button"
                                    onClick={() => answer(o)}
                                    className="group flex w-full items-center justify-between py-3.5 text-left text-[1.02rem] text-fg transition-colors duration-200 hover:text-accent focus-visible:text-accent focus-visible:outline-none"
                                  >
                                    {o}
                                    <span aria-hidden className="text-fg-2 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-accent">→</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </motion.div>
                        ) : (
                          <motion.div
                            key="write"
                            initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.3, delay: reduce ? 0 : 0.25, ease: EASE }}
                            className="mt-12"
                          >
                            <button type="button" onClick={write} className={EMBER_BUTTON}>
                              Write our experience
                              <span aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5">→</span>
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  )}

                  {phase.name === 'error' && (
                    <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} role="alert">
                      <p className="text-[1.15rem] text-fg">{phase.message}</p>
                      <button type="button" onClick={phase.retry === 'read' ? read : write} className={`${QUIET_BUTTON} mt-5`}>
                        Try again
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.section>
          )}

          {phase.name === 'writing' && understood && <WritingScene key="writing" lines={creationLines(understood.context)} />}

          {phase.name === 'reveal' &&
            (phase.pkg.format === 'sorting' ? (
              <SortingPreview key="reveal" pkg={phase.pkg} />
            ) : (
              <ExperienceReveal key="reveal" pkg={phase.pkg} />
            ))}
        </AnimatePresence>
      </main>
    </div>
  )
}

/** Three quiet dots, filling in turn: the only "loading" mark on daylight pages. */
function Dots() {
  const reduce = useReducedMotion()
  return (
    <span aria-hidden className="flex gap-1">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-fg"
          animate={reduce ? { opacity: 0.5 } : { opacity: [0.15, 0.8, 0.15] }}
          transition={reduce ? undefined : { duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
        />
      ))}
    </span>
  )
}
