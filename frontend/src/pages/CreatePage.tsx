import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import Atmosphere from '../components/Atmosphere'
import ExperienceReveal from '../components/ExperienceReveal'
import SortingPreview from '../components/sorting/SortingPreview'
import OfflineLabel from '../components/OfflineLabel'
import WritingScene from '../components/WritingScene'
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
    'Lighting the lanterns…',
    `Listening for what ${c.occasion} means to your ${c.group}…`,
    c.remote ? 'Drawing one thread between every city…' : 'Pulling the chairs a little closer…',
    'Choosing a voice for your host…',
    'Mixing four lantern colours…',
    'Asking the questions worth talking about…',
  ]
}

export default function CreatePage() {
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
    <>
      <Atmosphere embers={8} />
      <main className="relative z-10 mx-auto min-h-[100svh] w-full max-w-[42rem] px-6 sm:px-8 lg:max-w-[48rem]">
        <nav className="flex items-center justify-between pt-6 sm:pt-8">
          <Link to="/" className="flex items-center gap-3" aria-label="AFTERGLOW home">
            <span className="h-1.5 w-1.5 rounded-full bg-ember shadow-[0_0_12px_2px_rgba(232,147,58,0.7)]" />
            <span className="text-[0.72rem] font-medium tracking-[0.42em] text-parchment/85">AFTERGLOW</span>
          </Link>
          {showPrompt && (
            <Link to="/" className="text-[0.8rem] text-parchment/45 transition-colors hover:text-parchment">
              Start over
            </Link>
          )}
        </nav>

        <AnimatePresence mode="wait">
          {showPrompt && (
            <motion.section
              key="intake"
              exit={{ opacity: 0, y: reduce ? 0 : -10, transition: { duration: 0.6 } }}
              className="flex min-h-[calc(100svh-5rem)] flex-col justify-center pb-20"
            >
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 1 }}
                className="text-[0.68rem] tracking-[0.42em] text-parchment/45"
              >
                YOUR MOMENT
              </motion.p>
              <motion.blockquote
                data-testid="create-prompt"
                initial={{ opacity: 0, y: reduce ? 0 : 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 1, ease: EASE }}
                className="mt-6 border-l border-ember/60 pl-5 font-display text-[1.7rem] font-light italic leading-snug text-parchment sm:text-[2.1rem]"
              >
                {prompt}
              </motion.blockquote>

              <div className="mt-10 min-h-[12rem]">
                <AnimatePresence mode="wait">
                  {phase.name === 'reading' && (
                    <motion.p
                      key="reading"
                      data-testid="reading"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: reduce ? 0.7 : [0.35, 0.85, 0.35] }}
                      exit={{ opacity: 0, transition: { duration: 0.4 } }}
                      transition={reduce ? { duration: 0.6 } : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                      className="font-display text-xl italic text-ember-glow/80"
                    >
                      Reading your evening…
                    </motion.p>
                  )}

                  {phase.name === 'understood' && understood && (
                    <motion.div
                      key="understood"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.8 }}
                    >
                      <div className="flex items-center gap-3">
                        <p className="text-[0.68rem] tracking-[0.32em] text-parchment/40">WHAT I HEARD</p>
                        {understood.source === 'fallback' && <OfflineLabel />}
                      </div>
                      <ul data-testid="understood" className="mt-4 flex flex-wrap items-center gap-x-1 gap-y-2">
                        {chipsFor(understood.context).map((chip, i, arr) => (
                          <motion.li
                            key={chip}
                            layout
                            initial={{ opacity: 0, y: reduce ? 0 : 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.7, delay: reduce ? 0 : i * 0.12, ease: EASE }}
                            className="flex items-center gap-1"
                          >
                            <span className="whitespace-nowrap rounded-full border border-parchment/12 bg-parchment/[0.03] px-3 py-1 text-[0.85rem] text-parchment/80">
                              {chip}
                            </span>
                            {/* trailing dot, so a wrapped line never starts with one */}
                            {i < arr.length - 1 && <span aria-hidden className="px-1 text-ember/60">·</span>}
                          </motion.li>
                        ))}
                      </ul>

                      <AnimatePresence mode="wait">
                        {followUp ? (
                          <motion.div
                            key="followup"
                            data-testid="follow-up"
                            initial={{ opacity: 0, y: reduce ? 0 : 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, transition: { duration: 0.35 } }}
                            transition={{ duration: 0.9, delay: reduce ? 0 : 0.6, ease: EASE }}
                            className="mt-10"
                          >
                            <p className="font-display text-[1.5rem] font-light leading-snug text-parchment sm:text-[1.7rem]">
                              {followUp.question}
                            </p>
                            <div className="mt-4 flex flex-wrap gap-2.5">
                              {followUp.options.map((o) => (
                                <button
                                  key={o}
                                  type="button"
                                  onClick={() => answer(o)}
                                  className="rounded-full border border-parchment/15 px-5 py-2 text-[0.88rem] text-parchment/75 transition-colors duration-300 hover:border-ember/60 hover:text-parchment focus-visible:border-ember focus-visible:outline-none active:bg-ember/10"
                                >
                                  {o}
                                </button>
                              ))}
                            </div>
                          </motion.div>
                        ) : (
                          <motion.div
                            key="write"
                            initial={{ opacity: 0, y: reduce ? 0 : 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.9, delay: reduce ? 0 : 0.4, ease: EASE }}
                            className="mt-10"
                          >
                            <button
                              type="button"
                              onClick={write}
                              className="group inline-flex items-center gap-3 rounded-full border border-ember bg-ember px-7 py-3.5 text-[0.95rem] font-medium text-ink shadow-[0_8px_40px_-8px_rgba(232,147,58,0.6)] transition-all duration-700 ease-glow hover:border-ember-glow hover:bg-ember-glow hover:shadow-[0_10px_50px_-6px_rgba(232,147,58,0.8)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ember-glow"
                            >
                              Write our experience
                              <span aria-hidden className="transition-transform duration-500 ease-glow group-hover:translate-x-1">→</span>
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  )}

                  {phase.name === 'error' && (
                    <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} role="alert">
                      <p className="font-display text-xl italic text-parchment/80">{phase.message}</p>
                      <button
                        type="button"
                        onClick={phase.retry === 'read' ? read : write}
                        className="mt-4 text-sm text-ember-glow/80 underline decoration-ember/40 underline-offset-4 hover:text-ember-glow"
                      >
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
    </>
  )
}
