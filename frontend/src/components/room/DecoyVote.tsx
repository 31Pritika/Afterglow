import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import type { RoomView } from '../../lib/api'
import OfflineLabel from '../OfflineLabel'
import SkipWaiting from './SkipWaiting'
import StageHeader from './StageHeader'
import WaitingCircle from './WaitingCircle'
import { EASE, EMBER_BUTTON } from './ui'

type Props = { room: RoomView; onSubmit: (entryId: string) => Promise<void>; onAdvance: () => Promise<void> }

/** Stage II: one entry was invented. Tap the one you think never happened, then confirm. */
export default function DecoyVote({ room, onSubmit, onAdvance }: Props) {
  const reduce = useReducedMotion()
  const entries = room.entries ?? []
  const [choice, setChoice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const voted = room.your_submission

  const confirm = async () => {
    if (!choice || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(choice)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <motion.section data-testid="decoy" exit={{ opacity: 0, transition: { duration: 0.6 } }} className="pb-24 pt-10 sm:pt-14">
      <StageHeader room={room} compact />

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 1.2, delay: reduce ? 0 : 1.2 } }}
        className="mt-12"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="font-display text-[clamp(1.7rem,7vw,2.3rem)] font-light italic leading-tight text-ember-glow">
            One of these never happened.
          </p>
          {room.sources.decoy === 'fallback' && <OfflineLabel />}
        </div>
        <p className="mt-2 text-[0.9rem] text-parchment-dim">
          {voted ? 'Your vote is cast. No changing your mind now.' : 'Tap the one you think was invented.'}
        </p>

        <ul role="radiogroup" aria-label="Which moment never happened?" className="mt-8 border-t border-parchment/8">
          {entries.map((e, i) => {
            const selected = (voted ?? choice) === e.id
            const locked = e.yours || voted !== null
            return (
              <motion.li
                key={e.id}
                initial={{ opacity: 0, y: reduce ? 0 : 10, filter: reduce ? 'none' : 'blur(4px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ duration: 1, ease: EASE, delay: reduce ? 0 : 1.6 + i * 0.25 }}
                className="border-b border-parchment/8"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid="entry"
                  data-yours={e.yours}
                  disabled={locked}
                  onClick={() => setChoice(e.id)}
                  className={`relative flex w-full gap-4 py-5 pl-5 pr-2 text-left transition-colors duration-500 ease-glow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ember/60 ${
                    e.yours ? 'cursor-not-allowed' : voted ? 'cursor-default' : 'hover:bg-ember/[0.04] active:bg-ember/[0.07]'
                  }`}
                >
                  <motion.span
                    aria-hidden
                    className="absolute inset-y-3 left-0 w-px origin-top bg-ember"
                    animate={{ scaleY: selected ? 1 : 0, opacity: selected ? 1 : 0 }}
                    transition={{ duration: 0.6, ease: EASE }}
                  />
                  <span
                    className={`font-display text-[1.22rem] leading-snug transition-colors duration-500 ${
                      e.yours ? 'text-parchment/35' : selected ? 'text-ember-glow' : voted ? 'text-parchment/50' : 'text-parchment'
                    }`}
                  >
                    {e.text}
                  </span>
                  {e.yours && (
                    <span className="ml-auto shrink-0 self-start pt-1.5 text-[0.66rem] tracking-[0.22em] text-parchment/40">
                      YOURS
                    </span>
                  )}
                </button>
              </motion.li>
            )
          })}
        </ul>

        <AnimatePresence mode="wait">
          {voted === null ? (
            <motion.div key="confirm" exit={{ opacity: 0, transition: { duration: 0.4 } }} className="mt-8">
              <button type="button" onClick={confirm} disabled={!choice || busy} className={EMBER_BUTTON}>
                {busy ? 'Casting…' : 'This one never happened'}
              </button>
              {error && (
                <p role="alert" className="mt-4 font-display text-lg italic text-ember-glow/85">
                  {error}
                </p>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="wait"
              data-testid="decoy-waiting"
              initial={{ opacity: 0, y: reduce ? 0 : 8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 1, ease: EASE } }}
              className="mt-12"
            >
              <WaitingCircle room={room} />
            </motion.div>
          )}
        </AnimatePresence>
        <SkipWaiting room={room} onAdvance={onAdvance} />
      </motion.div>
    </motion.section>
  )
}
