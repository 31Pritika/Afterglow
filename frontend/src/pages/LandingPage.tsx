import { motion, useReducedMotion } from 'framer-motion'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import PromptBox from '../components/PromptBox'
import Wordmark, { FRAME, GRID } from '../components/day/Wordmark'
import { EMBER_BUTTON } from '../components/room/ui'
import { DuskHero, LanternMark, StarMark, WavyRule } from '../components/scene/DuskScene'
import { useTheme } from '../lib/theme'
import SoundToggle from '../components/SoundToggle'

const EXAMPLES = [
  {
    label: "Family across cities, New Year's Eve",
    text: "New Year's Eve with my family, 4 of us in 3 cities, about 40 minutes",
  },
  {
    label: 'College friends, Christmas night',
    text: 'Christmas night with my college friends who moved away, 5 of us, about an hour',
  },
  {
    label: 'Long-distance winter evening',
    text: 'A long-distance winter evening with my partner, just the two of us, 30 minutes',
  },
]

const STEPS = [
  {
    n: '01',
    title: 'Describe the evening',
    body: 'One sentence. Who’s coming, from where, and how long you have.',
  },
  {
    n: '02',
    title: 'Everyone joins by phone',
    body: 'Open a room and send the link. No app and no sign-up. Keep the video call running.',
  },
  {
    n: '03',
    title: 'Talk, then promise',
    body: 'Four quick questions sort each of you into a lantern. Every reveal comes with something to say out loud. It ends with one small promise each.',
  },
]

const EASE = [0.22, 1, 0.36, 1] as const

export default function LandingPage() {
  useTheme('day')
  const reduce = useReducedMotion()
  const navigate = useNavigate()
  const [prompt, setPrompt] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const canSubmit = prompt.trim().length > 0

  const submit = () => {
    if (!canSubmit) return
    navigate('/create', { state: { prompt: prompt.trim() } })
  }

  const rise = (i: number) => ({
    initial: { opacity: 0, y: reduce ? 0 : 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.3, ease: EASE, delay: reduce ? 0 : 0.05 + i * 0.06 },
  })

  return (
    <div className="min-h-[100svh] bg-bg text-fg">
      <header className={`${FRAME} flex items-center justify-between py-5 sm:py-7`}>
        <Wordmark />
        <div className="flex items-center gap-5">
          <a href="#how" className="text-[0.88rem] text-fg-2 transition-colors duration-200 hover:text-fg">
            How it works
          </a>
          <SoundToggle />
        </div>
      </header>

      <main>
        {/* ——— Hero ——— */}
        <section className={`${FRAME} border-t border-line pb-20 pt-10 sm:pt-14 lg:pb-28`}>
          <div className={`${GRID} gap-y-12`}>
            <div className="col-span-4 md:col-span-7 lg:col-span-7">
              <motion.p {...rise(0)} className="text-[0.88rem] text-fg-2">
                For New Year’s Eve, on the family call
              </motion.p>
              <motion.h1
                {...rise(1)}
                className="headline mt-5 text-[clamp(2.7rem,10vw,6rem)] lg:text-[clamp(4rem,5.8vw,6.6rem)]"
              >
                Far apart this New&nbsp;Year’s? Spend it <span className="text-accent">together</span> anyway.
              </motion.h1>
              <motion.p {...rise(2)} className="mt-7 max-w-[34rem] text-[1.05rem] leading-[1.55] text-fg-2 sm:text-[1.12rem]">
                Afterglow is a short game you play on your phones while you’re on the call. It gives
                everyone something real to talk about, and ends with a small promise to each other.
              </motion.p>

              <motion.div {...rise(3)} className="mt-12 max-w-[40rem]">
                <PromptBox ref={inputRef} value={prompt} onChange={setPrompt} onSubmit={submit} />
              </motion.div>

              <motion.div {...rise(4)} className="mt-6 max-w-[40rem]">
                <p className="text-[0.82rem] text-fg-2">Or start from one of these</p>
                <ul className="mt-2 border-t border-line">
                  {EXAMPLES.map((c) => (
                    <li key={c.label} className="border-b border-line">
                      <button
                        type="button"
                        onClick={() => {
                          setPrompt(c.text)
                          inputRef.current?.focus()
                        }}
                        className="group flex w-full items-center justify-between gap-4 py-3.5 text-left text-[0.98rem] text-fg transition-colors duration-200 hover:text-accent focus-visible:text-accent focus-visible:outline-none"
                      >
                        {c.label}
                        <span aria-hidden className="text-fg-2 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-accent">
                          →
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </motion.div>

              <motion.div {...rise(5)} className="mt-10 flex items-center gap-5">
                <button type="button" onClick={submit} disabled={!canSubmit} className={EMBER_BUTTON}>
                  Create the experience
                  <span aria-hidden className="transition-transform duration-200 group-enabled:group-hover:translate-x-0.5">→</span>
                </button>
                <span className="hidden text-[0.8rem] text-fg-2 sm:inline">Ctrl / ⌘ + Enter</span>
              </motion.div>
            </div>

            {/* The figure: what the room looks like, at a glance. */}
            <motion.figure {...rise(3)} className="col-span-4 md:col-span-5 lg:col-span-4 lg:col-start-9 md:pt-2">
              <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-plum">
                <DuskHero animate={!reduce} />
                <p className="absolute left-4 top-4 text-[0.75rem] text-cream/75">Room 7KQ2MD · 4 here</p>
              </div>
              <figcaption className="mt-3 flex gap-3 text-[0.82rem] leading-snug text-fg-2">
                <LanternMark className="mt-[2px]" />
                <span>Four people in three cities. Every answer lifts your lantern a little higher, and everyone sees it rise.</span>
              </figcaption>
            </motion.figure>
          </div>
        </section>

        {/* ——— How it works ——— */}
        <section id="how" className="grain scroll-mt-4 bg-[#f3d9d2] py-16 sm:py-24">
          <div className={`${FRAME} ${GRID} gap-y-10`}>
            <h2 className="col-span-4 text-[0.88rem] text-fg-2 md:col-span-3">How it works</h2>
            <ol className="col-span-4 grid gap-y-10 md:col-span-9 md:grid-cols-3 md:gap-x-6">
              {STEPS.map((s, i) => (
                <motion.li
                  key={s.n}
                  initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-10%' }}
                  transition={{ duration: 0.3, ease: EASE, delay: reduce ? 0 : i * 0.08 }}
                  className="border-t border-ink/15 pt-4 md:border-t-0 md:pt-0"
                >
                  <span className="flex items-center gap-2 text-[0.88rem] text-accent [font-variant-numeric:tabular-nums]">
                    <StarMark />
                    {s.n}
                  </span>
                  <h3 className="mt-3 text-[1.55rem] display leading-[1.1] sm:text-[1.75rem]">{s.title}</h3>
                  <p className="mt-3 max-w-[22rem] text-[0.98rem] leading-[1.55] text-fg-2">{s.body}</p>
                </motion.li>
              ))}
            </ol>
          </div>
        </section>

        <section className={`${FRAME} py-20 sm:py-28`}>
          <div className={GRID}>
            <WavyRule className="col-span-4 mb-8 max-w-[14rem] text-accent md:col-span-9 md:col-start-4" />
            <p className="col-span-4 text-[clamp(1.8rem,4.4vw,3.2rem)] display leading-[1.05] md:col-span-9 md:col-start-4">
              It doesn’t replace the call. It gives the call something to talk about.
            </p>
          </div>
        </section>
      </main>

      <footer className={`${FRAME} border-t border-line py-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3 text-[0.8rem] text-fg-2">
          <span>Afterglow, made for Winter Hacks 2026</span>
          <a href="#top" onClick={() => window.scrollTo({ top: 0 })} className="hover:text-fg">
            Back to top
          </a>
        </div>
      </footer>
    </div>
  )
}
