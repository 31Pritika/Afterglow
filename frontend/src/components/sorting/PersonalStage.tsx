import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import type { RoomView } from '../../lib/api'
import SkipWaiting from '../room/SkipWaiting'
import WaitingCircle from '../room/WaitingCircle'
import { EASE, EMBER_BUTTON, QUIET_BUTTON, hostShortName } from '../room/ui'
import { Ask, Choice, ErrorLine, Eyebrow, HostLine, TypeDot } from './parts'
import { screen, shortType, useAction } from './lib'

type Props = {
  room: RoomView
  onPersonal: (option: number) => Promise<void>
  onPredict: (guesses: Record<string, number>) => Promise<void>
  onAdvance: () => Promise<void>
}

const enter = (reduce: boolean | null) => ({
  initial: { opacity: 0, y: reduce ? 0 : 18, filter: reduce ? 'none' : 'blur(6px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  exit: { opacity: 0, y: reduce ? 0 : -12, transition: { duration: 0.35 } },
  transition: { duration: reduce ? 0.2 : 0.9, ease: EASE },
})

/** One question written for you alone, then: how well do you know each other? */
export default function PersonalStage({ room, onPersonal, onPredict, onAdvance }: Props) {
  const reduce = useReducedMotion()
  const s = room.sorting!
  const host = hostShortName(room.experience.host_name)
  const [answered, setAnswered] = useState(s.your_personal !== null)
  const [picked, setPicked] = useState<number | null>(s.your_personal)
  const [guessed, setGuessed] = useState(s.predicted)
  const { error, run } = useAction()

  const choose = async (i: number) => {
    if (picked !== null && !error) return
    setPicked(i)
    const ok = await run(() => Promise.all([onPersonal(i), new Promise((r) => setTimeout(r, reduce ? 120 : 520))]))
    if (ok) setAnswered(true)
    else setPicked(null)
  }

  const showPersonal = !answered && s.your_personal === null
  const showPredict = !showPersonal && !guessed && !s.predicted

  return (
    <motion.section data-testid="personal-stage" exit={screen.exit} className={screen.className}>
      <AnimatePresence mode="wait">
        {showPersonal && s.personal ? (
          <motion.div key="personal" data-testid="personal" {...enter(reduce)}>
            <Eyebrow>JUST FOR YOU</Eyebrow>
            <Ask testId="personal-question">{s.personal.question}</Ask>
            <div className="mt-4">
              <HostLine host={host} delay={0.6}>Nobody else sees this one.</HostLine>
            </div>
            <div className="mt-9 space-y-3">
              {s.personal.options.map((text, i) => (
                <Choice key={i} chosen={picked === i} dim={picked !== null && picked !== i} disabled={picked !== null} onClick={() => choose(i)}>
                  {text}
                </Choice>
              ))}
            </div>
            <ErrorLine error={error} />
          </motion.div>
        ) : showPredict ? (
          <motion.div key="predict" {...enter(reduce)}>
            <Predict room={room} host={host} onPredict={onPredict} onDone={() => setGuessed(true)} />
          </motion.div>
        ) : (
          <motion.div key="wait" data-testid="predict-done" {...enter(reduce)}>
            <Eyebrow>GUESSES LOCKED</Eyebrow>
            <p className="mt-6 font-display text-[clamp(2rem,8.6vw,3rem)] font-light leading-[1.08] text-parchment">
              The lanterns are nearly ready.
            </p>
            <div className="mt-12">
              <WaitingCircle room={room} busyLabel="guessing…" doneLabel="ready" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <SkipWaiting room={room} onAdvance={onAdvance} />
    </motion.section>
  )
}

/** For each other player, tap the lantern you think they'll get. Skippable. */
function Predict({
  room,
  host,
  onPredict,
  onDone,
}: {
  room: RoomView
  host: string
  onPredict: (g: Record<string, number>) => Promise<void>
  onDone: () => void
}) {
  const s = room.sorting!
  const others = room.players.filter((p) => p.id !== room.you.id)
  const [guesses, setGuesses] = useState<Record<string, number>>({})
  const { busy, error, run } = useAction()
  const count = Object.keys(guesses).length

  const send = async (g: Record<string, number>) => {
    if (await run(() => onPredict(g))) onDone()
  }
  const toggle = (pid: string, t: number) =>
    setGuesses((g) => {
      const next = { ...g }
      if (next[pid] === t) delete next[pid]
      else next[pid] = t
      return next
    })

  return (
    <div data-testid="predict">
      <Eyebrow>HOW WELL DO YOU KNOW EACH OTHER?</Eyebrow>
      <Ask testId="predict-title">Guess their lantern.</Ask>
      <div className="mt-4">
        <HostLine host={host} delay={0.5}>Unsure? Skip it.</HostLine>
      </div>
      <ul className="mt-9 space-y-8">
        {others.map((p) => (
          <li key={p.id} data-testid="predict-player" data-player={p.id}>
            <p className="font-display text-[1.5rem] leading-tight text-parchment">{p.name}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {s.types.map((t, i) => {
                const on = guesses[p.id] === i
                return (
                  <button
                    key={t.name}
                    type="button"
                    data-testid="predict-type"
                    aria-pressed={on}
                    onClick={() => toggle(p.id, i)}
                    style={on ? { borderColor: t.hex, background: `${t.hex}1f`, color: t.hex } : undefined}
                    className={`flex min-h-[3.25rem] items-center gap-2.5 rounded-full border px-4 text-left text-[0.95rem] transition-all duration-500 ease-glow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ember/70 ${
                      on ? '' : guesses[p.id] !== undefined ? 'border-parchment/8 text-parchment/40' : 'border-parchment/14 text-parchment/85 hover:border-parchment/30'
                    }`}
                  >
                    <TypeDot type={t} size={7} />
                    {shortType(t)}
                  </button>
                )
              })}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-10 flex flex-wrap items-center gap-3">
        <button type="button" disabled={!count || busy} onClick={() => send(guesses)} className={EMBER_BUTTON}>
          {busy ? 'Locking in…' : 'Lock in guesses'}
        </button>
        <button type="button" disabled={busy} onClick={() => send({})} className={QUIET_BUTTON}>
          Skip
        </button>
      </div>
      <ErrorLine error={error} />
    </div>
  )
}
