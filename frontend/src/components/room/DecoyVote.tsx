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
    <motion.section data-testid="decoy" exit={{ opacity: 0, transition: { duration: 0.3 } }} className="pb-24 pt-10 sm:pt-14">
      <StageHeader room={room} compact />

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.3, delay: reduce ? 0 : 1.2 } }}
        className="mt-12"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-[clamp(1.7rem,7vw,2.3rem)] leading-tight text-accent">
            One of these never happened.
          </p>
          {room.sources.decoy === 'fallback' && <OfflineLabel />}
        </div>
        <p className="mt-2 text-[0.9rem] text-fg-2">
          {voted ? 'Your vote is cast. No changing your mind now.' : 'Tap the one you think was invented.'}
        </p>

        <ul role="radiogroup" aria-label="Which moment never happened?" className="mt-8 border-t border-line">
          {entries.map((e, i) => {
            const selected = (voted ?? choice) === e.id
            const locked = e.yours || voted !== null
            return (
              <motion.li
                key={e.id}
                initial={{ opacity: 0, y: reduce ? 0 : 10, filter: reduce ? 'none' : 'none' }}
                animate={{ opacity: 1, y: 0, filter: 'none' }}
                transition={{ duration: 0.3, ease: EASE, delay: reduce ? 0 : 1.6 + i * 0.25 }}
                className="border-b border-line"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid="entry"
                  data-yours={e.yours}
                  disabled={locked}
                  onClick={() => setChoice(e.id)}
                  className={`relative flex w-full gap-4 py-5 pl-5 pr-2 text-left transition-colors duration-500 ease-glow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent/60 ${
                    e.yours ? 'cursor-not-allowed' : voted ? 'cursor-default' : 'hover:bg-accent/[0.04] active:bg-accent/[0.07]'
                  }`}
                >
                  <motion.span
                    aria-hidden
                    className="absolute inset-y-3 left-0 w-px origin-top bg-accent"
                    animate={{ scaleY: selected ? 1 : 0, opacity: selected ? 1 : 0 }}
                    transition={{ duration: 0.3, ease: EASE }}
                  />
                  <span
                    className={`text-[1.22rem] leading-snug transition-colors duration-500 ${
                      e.yours ? 'text-fg/35' : selected ? 'text-accent' : voted ? 'text-fg/50' : 'text-fg'
                    }`}
                  >
                    {e.text}
                  </span>
                  {e.yours && (
                    <span className="ml-auto shrink-0 self-start pt-1.5 text-[0.82rem] text-fg-2">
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
                <p role="alert" className="mt-4 text-lg text-accent/85">
                  {error}
                </p>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="wait"
              data-testid="decoy-waiting"
              initial={{ opacity: 0, y: reduce ? 0 : 8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE } }}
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
