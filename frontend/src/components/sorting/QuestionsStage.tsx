import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import type { QuestionView, RoomView } from '../../lib/api'
import SkipWaiting from '../room/SkipWaiting'
import WaitingCircle from '../room/WaitingCircle'
import { EASE, hostShortName } from '../room/ui'
import { Ask, Choice, ErrorLine, Eyebrow, HostLine } from './parts'
import { screen, useAction } from './lib'

type Props = {
  room: RoomView
  onAnswer: (question: number, option: number) => Promise<void>
  onAdvance: () => Promise<void>
}

const HOST_LINES = ['No wrong answers. Only yours.', 'Go with your gut.', 'Only I see this. Promise.', 'Last one. Then we talk.']
const HOLD_MS = 520 // the chosen answer glows a moment before the next question

/** Stage one: four shared questions, one per screen. Your lantern climbs a step with each tap. */
export default function QuestionsStage({ room, onAnswer, onAdvance }: Props) {
  const reduce = useReducedMotion()
  const s = room.sorting!
  const host = hostShortName(room.experience.host_name)
  const [local, setLocal] = useState<number[]>(s.your_answers)
  const [picked, setPicked] = useState<number | null>(null)
  const { error, run } = useAction()
  const done = Math.max(local.length, s.your_answers.length)
  const finished = done >= s.questions.length

  const choose = async (option: number) => {
    if (picked !== null) return
    const q = done
    setPicked(option)
    const ok = await run(async () => {
      await Promise.all([onAnswer(q, option), new Promise((r) => setTimeout(r, reduce ? 120 : HOLD_MS))])
    })
    if (ok) setLocal((l) => [...l.slice(0, q), option])
    setPicked(null)
  }

  return (
    <motion.section data-testid="questions" exit={screen.exit} className={screen.className}>
      <AnimatePresence mode="wait">
        {!finished ? (
          <motion.div
            key={`q-${done}`}
            initial={{ opacity: 0, y: reduce ? 0 : 18, filter: reduce ? 'none' : 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: reduce ? 0 : -14, filter: reduce ? 'none' : 'blur(4px)', transition: { duration: 0.35 } }}
            transition={{ duration: reduce ? 0.2 : 0.8, ease: EASE }}
          >
            <Eyebrow steps={s.questions.length} at={done}>
              QUESTION {done + 1} OF {s.questions.length}
            </Eyebrow>
            <Ask>{s.questions[done].text}</Ask>
            <div className="mt-4">
              <HostLine host={host} delay={0.5}>{HOST_LINES[done % HOST_LINES.length]}</HostLine>
            </div>
            <Options question={s.questions[done]} picked={picked} onChoose={choose} />
            <ErrorLine error={error} />
          </motion.div>
        ) : (
          <motion.div
            key="waiting"
            data-testid="questions-done"
            initial={{ opacity: 0, y: reduce ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduce ? 0.2 : 1, ease: EASE }}
          >
            <Eyebrow steps={s.questions.length} at={s.questions.length}>
              ALL FOUR ANSWERED
            </Eyebrow>
            <p className="mt-6 font-display text-[clamp(2rem,8.6vw,3rem)] font-light leading-[1.08] text-parchment">
              Your lantern is up.
            </p>
            <div className="mt-4">
              <HostLine host={host}>Look up. Watch theirs climb.</HostLine>
            </div>
            <div className="mt-12">
              <WaitingCircle room={room} busyLabel="choosing…" doneLabel="lit" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <SkipWaiting room={room} onAdvance={onAdvance} />
    </motion.section>
  )
}

function Options({ question, picked, onChoose }: { question: QuestionView; picked: number | null; onChoose: (i: number) => void }) {
  const reduce = useReducedMotion()
  const rise = (i: number) => ({
    initial: { opacity: 0, y: reduce ? 0 : 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduce ? 0.2 : 0.7, ease: EASE, delay: reduce ? 0 : 0.25 + i * 0.09 },
  })
  const common = (i: number) => ({
    chosen: picked === i,
    dim: picked !== null && picked !== i,
    disabled: picked !== null,
    onClick: () => onChoose(i),
  })

  if (question.kind === 'this_or_that') {
    return (
      <div role="group" aria-label={question.text} className="mt-9 flex flex-col items-stretch">
        <motion.div {...rise(0)}>
          <Choice {...common(0)} className="min-h-[5.5rem] justify-center text-center text-[1.45rem]">
            {question.options[0]}
          </Choice>
        </motion.div>
        <motion.p {...rise(1)} aria-hidden className="py-3 text-center font-display text-[1.2rem] italic text-ember-glow/70">
          or
        </motion.p>
        <motion.div {...rise(2)}>
          <Choice {...common(1)} className="min-h-[5.5rem] justify-center text-center text-[1.45rem]">
            {question.options[1]}
          </Choice>
        </motion.div>
      </div>
    )
  }

  return (
    <div role="group" aria-label={question.text} className="mt-9 space-y-3">
      {question.options.map((text, i) => (
        <motion.div key={i} {...rise(i)}>
          <Choice {...common(i)}>
            {question.kind === 'scale' && <Pips filled={i + 1} of={question.options.length} lit={picked === i} />}
            <span>{text}</span>
          </Choice>
        </motion.div>
      ))}
    </div>
  )
}

/** A 3-point scale reads at a glance: one, two, three lights. */
function Pips({ filled, of, lit }: { filled: number; of: number; lit: boolean }) {
  return (
    <span aria-hidden className="flex shrink-0 gap-1">
      {Array.from({ length: of }, (_, i) => (
        <span
          key={i}
          className={`h-1.5 w-1.5 rounded-full ${i < filled ? (lit ? 'bg-ember-glow' : 'bg-ember/75') : 'bg-parchment/15'}`}
        />
      ))}
    </span>
  )
}
