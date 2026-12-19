import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import type { RoomView } from '../../lib/api'
import SkipWaiting from '../room/SkipWaiting'
import WaitingCircle from '../room/WaitingCircle'
import { EASE, EMBER_BUTTON, hostShortName } from '../room/ui'
import { Ask, Choice, ErrorLine, Eyebrow, HostLine, TypeDot } from './parts'
import { screen, useAction } from './lib'

type Props = { room: RoomView; onPromise: (promise: number, to: string) => Promise<void>; onAdvance: () => Promise<void> }

/** Keep the glow: one small promise, for one person in the room. A thread runs from you to them. */
export default function GlowStage({ room, onPromise, onAdvance }: Props) {
  const reduce = useReducedMotion()
  const s = room.sorting!
  const host = hostShortName(room.experience.host_name)
  const typeOf = new Map(s.revealed.map((r) => [r.player_id, s.types[r.type_index]]))
  const others = room.players.filter((p) => p.id !== room.you.id)
  const [promise, setPromise] = useState<number | null>(null)
  const [to, setTo] = useState<string | null>(others.length === 1 ? others[0].id : null)
  const { busy, error, run } = useAction()
  const made = s.your_promise
  const whoRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (promise !== null) whoRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' })
  }, [promise, reduce])

  const names = new Map(room.players.map((p) => [p.id, p.name]))

  return (
    <motion.section data-testid="glow" exit={screen.exit} className={screen.className}>
      <AnimatePresence mode="wait">
        {!made ? (
          <motion.div key="choose" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.4 } }}>
            <Eyebrow>KEEP THE GLOW</Eyebrow>
            <Ask testId="glow-title">One small promise.</Ask>
            <div className="mt-4">
              <HostLine host={host} delay={0.5}>Tonight ends. This doesn’t have to.</HostLine>
            </div>
            <div className="mt-9 space-y-3">
              {s.promises.map((p, i) => (
                <Choice key={i} testId="promise" chosen={promise === i} dim={promise !== null && promise !== i} onClick={() => setPromise(i)}>
                  {p}
                </Choice>
              ))}
            </div>
            <AnimatePresence>
              {promise !== null && (
                <motion.div
                  ref={whoRef}
                  key="who"
                  initial={{ opacity: 0, y: reduce ? 0 : 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduce ? 0.2 : 0.8, ease: EASE }}
                  className="mt-12"
                >
                  <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">FOR</p>
                  <div className="mt-4 space-y-3">
                    {others.map((p) => {
                      const t = typeOf.get(p.id)
                      return (
                        <Choice key={p.id} testId="promise-to" chosen={to === p.id} dim={to !== null && to !== p.id} onClick={() => setTo(p.id)} accent={t?.hex}>
                          {t && <TypeDot type={t} />}
                          {p.name}
                        </Choice>
                      )
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={to === null || busy}
                    onClick={() => run(() => onPromise(promise, to!))}
                    className={`${EMBER_BUTTON} mt-9`}
                  >
                    {busy ? 'Promising…' : 'Promise it'}
                  </button>
                  <ErrorLine error={error} />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        ) : (
          <motion.div
            key="made"
            data-testid="glow-made"
            initial={{ opacity: 0, y: reduce ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduce ? 0.2 : 1, ease: EASE }}
          >
            <Eyebrow>PROMISED</Eyebrow>
            <p className="mt-6 text-[0.72rem] tracking-[0.3em] text-parchment/55">
              YOU <span className="text-ember-glow/80">→</span> {(names.get(made.to) ?? '').toUpperCase()}
            </p>
            <p className="mt-2 font-display text-[clamp(1.9rem,8vw,2.8rem)] font-light italic leading-[1.1] text-ember-glow">
              {s.promises[made.promise]}
            </p>
            <div className="mt-12">
              <WaitingCircle room={room} busyLabel="choosing…" doneLabel="promised" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <SkipWaiting room={room} onAdvance={onAdvance} />
    </motion.section>
  )
}
