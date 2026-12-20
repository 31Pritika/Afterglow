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
    initial: { opacity: 0, y: reduce ? 0 : y, filter: reduce ? 'none' : 'none' },
    animate: { opacity: 1, y: 0, filter: 'none' },
    transition: { duration: reduce ? 0.3 : 0.3, ease: EASE, delay: at * scale },
  })

  return (
    <motion.section data-testid="sorting-reveal" data-player={card.player_id} exit={screen.exit} className="pb-24 pt-12 sm:pt-16">
      <Eyebrow steps={card.total} at={card.index}>
        Lantern {card.index + 1} of {card.total}
      </Eyebrow>
      <AnimatePresence mode="wait">
        {!talk ? (
          <motion.div key="reading" exit={{ opacity: 0, y: reduce ? 0 : -10, filter: reduce ? 'none' : 'none', transition: { duration: 0.3 } }}>
            <motion.p
              data-testid="reveal-name"
              {...fade(0.2, 0)}
              className="mt-8 text-[clamp(2.6rem,12vw,4.4rem)] font-medium tracking-[-0.035em] leading-none text-fg"
            >
              {card.name}
              <motion.span
                animate={reduce ? undefined : { opacity: [0.2, 1, 0.2] }}
                transition={{ duration: 0.3, repeat: 1 }}
                className="text-fg/40"
              >
                …
              </motion.span>
            </motion.p>
            {mine && (
              <motion.p {...fade(0.9, 4)} className="mt-2 text-[0.8rem] text-fg/45">
                It’s you
              </motion.p>
            )}

            <motion.div
              initial={{ opacity: 0, scale: reduce ? 1 : 0.96, filter: reduce ? 'none' : 'none' }}
              animate={{ opacity: 1, scale: 1, filter: 'none' }}
              transition={{ duration: reduce ? 0.3 : 0.3, ease: EASE, delay: BURST_AT * scale }}
              className="mt-10"
            >
              <p className="text-[0.82rem] text-fg-2">{mine ? 'Your lantern' : 'Sorted into'}</p>
              <p
                data-testid="reveal-type"
                data-type-index={card.type_index}
                className="mt-2 text-[clamp(2.3rem,10vw,3.6rem)] font-medium tracking-[-0.035em] leading-[1.02]"
                style={{ color: type.hex }}
              >
                {type.name}
              </p>
            </motion.div>

            <motion.div {...fade(READING_AT, 8)} className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2">
              <p data-testid="reveal-reading" className="max-w-[34rem] text-[1.2rem] leading-[1.4] tracking-[-0.01em] text-fg/85">
                {card.reading}
              </p>
              {room.sources.readings === 'fallback' && <OfflineLabel />}
            </motion.div>

            {card.guessed > 0 && (
              <motion.p
                data-testid="reveal-guesses"
                {...fade(GUESS_AT, 6)}
                className="mt-8 border-l border-line pl-4 text-[1.05rem] text-fg"
              >
                {right.length ? `${joinNames(right)} saw it coming.` : 'Nobody saw that coming.'}
              </motion.p>
            )}

            <motion.div {...fade(GUESS_AT + 1.6, 0)} className="mt-10">
              <button
                type="button"
                onClick={() => setTalk(true)}
                className="text-[0.95rem] text-fg underline decoration-line underline-offset-4 transition-colors duration-200 hover:decoration-fg"
              >
                Say it out loud →
              </button>
            </motion.div>
          </motion.div>
        ) : (
          <motion.div
            key="talk"
            data-testid="talk"
            initial={{ opacity: 0, y: reduce ? 0 : 16, filter: reduce ? 'none' : 'none' }}
            animate={{ opacity: 1, y: 0, filter: 'none' }}
            transition={{ duration: reduce ? 0.3 : 0.3, ease: EASE }}
            className="pb-10 pt-12"
          >
            <p className="text-[0.82rem]" style={{ color: `${type.hex}cc` }}>
              Say it out loud
            </p>
            <p data-testid="talk-question" className="mt-5 text-[clamp(2.1rem,9vw,3.4rem)] font-medium tracking-[-0.035em] leading-[1.1] text-fg">
              {card.talk}
            </p>
            <AnimatePresence>
              {quiet && (
                <motion.div
                  key="quiet"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: reduce ? 0.3 : 0.3 }}
                  className="mt-12"
                  data-testid="talk-quiet"
                >
                  <p className="text-[1.05rem] text-fg-2">Take your time. Talk about it.</p>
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
