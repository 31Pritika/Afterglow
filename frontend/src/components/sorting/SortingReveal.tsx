import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'
import type { RoomView } from '../../lib/api'
import { skyBus } from '../../sky/bus'
import OfflineLabel from '../OfflineLabel'
import { EASE, EMBER_BUTTON, hostShortName } from '../room/ui'
import { ErrorLine, Eyebrow, HostLine } from './parts'
import { screen, useAction } from './lib'

type Props = { room: RoomView; onNext: () => Promise<void> }

// Beats, in seconds from the moment this player's turn begins (reduced motion compresses them).
const BURST_AT = 2.6
const READING_AT = 3.9
const GUESS_AT = 5.8
const TALK_AT = 12.5
const QUIET_AFTER = 2.4

const joinNames = (names: string[]) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/** One player at a time, on every screen: suspense, the burst, the reading, then a question to talk about. */
export default function SortingReveal({ room, onNext }: Props) {
  const reduce = useReducedMotion()
  const s = room.sorting!
  const card = s.reveal!
  const type = s.types[card.type_index]
  const host = hostShortName(room.experience.host_name)
  const hostPlayer = room.players.find((p) => p.is_host)
  const names = new Map(room.players.map((p) => [p.id, p.id === room.you.id ? 'You' : p.name]))
  const right = card.predicted_right.map((id) => names.get(id) ?? 'Someone')
  const mine = card.player_id === room.you.id
  const last = card.index + 1 >= card.total
  const scale = reduce ? 0.15 : 1
  const [talk, setTalk] = useState(false)
  const [quiet, setQuiet] = useState(false)
  const { busy, error, run } = useAction()

  // The sky: release this lantern's colour on the beat, then send each right guess as a spark.
  // Keyed on values, not the card object: every poll brings a new object and must not restart the beats.
  const guessers = card.predicted_right.join(' ')
  useEffect(() => {
    const timers = [
      setTimeout(() => skyBus.emit({ type: 'release', id: card.player_id }), BURST_AT * scale * 1000),
      ...guessers
        .split(' ')
        .filter(Boolean)
        .map((pid, i) =>
          setTimeout(() => skyBus.emit({ type: 'spark', playerId: pid, toPlayer: card.player_id }), (GUESS_AT + 0.3 + i * 0.45) * scale * 1000),
        ),
      setTimeout(() => setTalk(true), TALK_AT * scale * 1000),
    ]
    return () => timers.forEach(clearTimeout)
  }, [card.player_id, guessers, scale])

  useEffect(() => {
    if (!talk) return
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
    const t = setTimeout(() => setQuiet(true), QUIET_AFTER * scale * 1000)
    return () => clearTimeout(t)
  }, [talk, reduce, scale])

  const fade = (at: number, y = 12) => ({
    initial: { opacity: 0, y: reduce ? 0 : y, filter: reduce ? 'none' : 'blur(6px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    transition: { duration: reduce ? 0.3 : 1.3, ease: EASE, delay: at * scale },
  })

  return (
    <motion.section data-testid="sorting-reveal" data-player={card.player_id} exit={screen.exit} className="pb-24 pt-12 sm:pt-16">
      <Eyebrow steps={card.total} at={card.index}>
        LANTERN {card.index + 1} OF {card.total}
      </Eyebrow>
      <AnimatePresence mode="wait">
        {!talk ? (
          <motion.div key="reading" exit={{ opacity: 0, y: reduce ? 0 : -10, filter: reduce ? 'none' : 'blur(4px)', transition: { duration: 0.6 } }}>
            <motion.p
              data-testid="reveal-name"
              {...fade(0.2, 0)}
              className="mt-8 font-display text-[clamp(2.6rem,12vw,4.4rem)] font-light leading-none text-parchment"
            >
              {card.name}
              <motion.span
                animate={reduce ? undefined : { opacity: [0.2, 1, 0.2] }}
                transition={{ duration: 1.4, repeat: 1 }}
                className="text-ember-glow/80"
              >
                …
              </motion.span>
            </motion.p>
            {mine && (
              <motion.p {...fade(0.9, 4)} className="mt-2 text-[0.8rem] tracking-[0.3em] text-parchment/45">
                IT’S YOU
              </motion.p>
            )}

            <motion.div
              initial={{ opacity: 0, scale: reduce ? 1 : 0.96, filter: reduce ? 'none' : 'blur(12px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              transition={{ duration: reduce ? 0.3 : 1.6, ease: EASE, delay: BURST_AT * scale }}
              className="mt-10"
            >
              <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">{mine ? 'YOUR LANTERN' : 'SORTED INTO'}</p>
              <p
                data-testid="reveal-type"
                data-type-index={card.type_index}
                className="mt-2 font-display text-[clamp(2.3rem,10vw,3.6rem)] font-light leading-[1.02]"
                style={{ color: type.hex, textShadow: `0 0 44px ${type.hex}66` }}
              >
                {type.name}
              </p>
            </motion.div>

            <motion.div {...fade(READING_AT, 8)} className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2">
              <p data-testid="reveal-reading" className="max-w-[34rem] font-display text-[1.32rem] leading-snug text-parchment/88">
                {card.reading}
              </p>
              {room.sources.readings === 'fallback' && <OfflineLabel />}
            </motion.div>

            {card.guessed > 0 && (
              <motion.p
                data-testid="reveal-guesses"
                {...fade(GUESS_AT, 6)}
                className="mt-8 border-l border-ember/60 pl-4 font-display text-[1.15rem] italic text-ember-glow/85"
              >
                {right.length ? `${joinNames(right)} saw it coming.` : 'Nobody saw that coming.'}
              </motion.p>
            )}

            <motion.div {...fade(GUESS_AT + 1.6, 0)} className="mt-10">
              <button
                type="button"
                onClick={() => setTalk(true)}
                className="text-[0.85rem] text-parchment/50 underline decoration-parchment/20 underline-offset-4 transition-colors hover:text-parchment/80"
              >
                Say it out loud →
              </button>
            </motion.div>
          </motion.div>
        ) : (
          <motion.div
            key="talk"
            data-testid="talk"
            initial={{ opacity: 0, y: reduce ? 0 : 16, filter: reduce ? 'none' : 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: reduce ? 0.3 : 1.4, ease: EASE }}
            className="pb-10 pt-12"
          >
            <p className="text-[0.68rem] tracking-[0.42em]" style={{ color: `${type.hex}cc` }}>
              SAY IT OUT LOUD
            </p>
            <p data-testid="talk-question" className="mt-5 font-display text-[clamp(2.1rem,9vw,3.4rem)] font-light leading-[1.1] text-parchment">
              {card.talk}
            </p>
            <AnimatePresence>
              {quiet && (
                <motion.div
                  key="quiet"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: reduce ? 0.3 : 1.6 }}
                  className="mt-12"
                  data-testid="talk-quiet"
                >
                  <motion.p
                    animate={reduce ? undefined : { opacity: [0.45, 0.9, 0.45] }}
                    transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
                    className="font-display text-[1.3rem] italic text-parchment/70"
                  >
                    Take your time — talk about it.
                  </motion.p>
                  <div className="mt-8">
                    {room.you.is_host ? (
                      <>
                        <button type="button" disabled={busy} onClick={() => run(onNext)} className={EMBER_BUTTON}>
                          {busy ? 'Moving on…' : last ? 'On to the promises' : 'Next lantern'}
                          <span aria-hidden>→</span>
                        </button>
                        <ErrorLine error={error} />
                      </>
                    ) : (
                      <HostLine host={host}>{hostPlayer ? `${hostPlayer.name} moves on when you’re ready.` : 'We move on when you’re ready.'}</HostLine>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  )
}
