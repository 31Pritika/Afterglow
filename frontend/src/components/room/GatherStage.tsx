import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import type { RoomView } from '../../lib/api'
import SkipWaiting from './SkipWaiting'
import StageHeader from './StageHeader'
import WaitingCircle from './WaitingCircle'
import { EASE, EMBER_BUTTON, hostShortName } from './ui'

const MAX = 240

type Props = { room: RoomView; onSubmit: (value: string) => Promise<void>; onAdvance: () => Promise<void> }

/** Stage I: everyone privately writes one thing. Then names light up as the others finish. */
export default function GatherStage({ room, onSubmit, onAdvance }: Props) {
  const reduce = useReducedMotion()
  const stage = room.current_stage!
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const host = hostShortName(room.experience.host_name)
  const mine = room.your_submission
  const trimmed = text.trim()

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!trimmed || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(trimmed)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <motion.section
      data-testid="gather"
      exit={{ opacity: 0, transition: { duration: 0.6 } }}
      className="pb-24 pt-10 sm:pt-14"
    >
      <StageHeader room={room} />
      <AnimatePresence mode="wait">
        {mine === null ? (
          <motion.form
            key="write"
            onSubmit={send}
            initial={{ opacity: 0, y: reduce ? 0 : 12 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 1, ease: EASE, delay: reduce ? 0 : 1.4 } }}
            exit={{ opacity: 0, y: reduce ? 0 : -8, transition: { duration: 0.5 } }}
            className="mt-12"
          >
            <label htmlFor="gather-answer" className="block text-[1.02rem] leading-relaxed text-parchment">
              {stage.prompt}
            </label>
            <p className="mt-1 text-[0.8rem] text-parchment/45">Only {host} will read it, for now.</p>
            <div className="relative mt-6">
              <textarea
                id="gather-answer"
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, MAX))}
                placeholder={stage.placeholder}
                rows={3}
                maxLength={MAX}
                className="block w-full resize-none bg-transparent pb-3 font-display text-[1.4rem] leading-snug text-parchment caret-ember outline-none placeholder:italic placeholder:text-parchment/25 sm:text-[1.6rem]"
              />
              <div className="relative h-px w-full bg-parchment/20">
                <motion.div
                  className="absolute inset-0 origin-left bg-ember"
                  animate={{ scaleX: trimmed ? 1 : 0 }}
                  transition={{ duration: 0.9, ease: EASE }}
                />
              </div>
              <p className="mt-2 text-right text-[0.72rem] tabular-nums text-parchment/35">
                {text.length} / {MAX}
              </p>
            </div>
            <button type="submit" disabled={!trimmed || busy} className={`${EMBER_BUTTON} mt-6`}>
              {busy ? 'Sealing it…' : 'Hand it over'}
              <span aria-hidden className="transition-transform duration-500 ease-glow group-enabled:group-hover:translate-x-1">→</span>
            </button>
            {error && (
              <p role="alert" className="mt-4 font-display text-lg italic text-ember-glow/85">
                {error}
              </p>
            )}
          </motion.form>
        ) : (
          <motion.div
            key="wait"
            data-testid="gather-waiting"
            initial={{ opacity: 0, y: reduce ? 0 : 10 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 1, ease: EASE } }}
            className="mt-12"
          >
            <p className="font-display text-[1.7rem] font-light leading-snug text-parchment">Your lantern is lit.</p>
            <p className="mt-3 border-l border-parchment/15 pl-4 font-display text-[1.1rem] italic leading-snug text-parchment/55">
              “{mine}”
            </p>
            <div className="mt-10">
              <WaitingCircle room={room} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <SkipWaiting room={room} onAdvance={onAdvance} />
    </motion.section>
  )
}
