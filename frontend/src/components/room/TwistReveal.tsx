import { motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import type { RoomView } from '../../lib/api'
import OfflineLabel from '../OfflineLabel'
import { EASE, EMBER_BUTTON, EYEBROW, hostShortName, withArticle } from './ui'

type Props = { room: RoomView; onContinue: () => Promise<void> }

const LINE_GAP = 1.4

/** Stage III, resolved: the host closes the twist line by line, then everyone's answers by name. */
export default function TwistReveal({ room, onContinue }: Props) {
  const reduce = useReducedMotion()
  const r = room.twist_reveal!
  const twist = room.twist
  const host = room.players.find((p) => p.is_host)
  const hostName = hostShortName(room.experience.host_name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const scale = reduce ? 0.1 : 1
  const fade = (s: number, y = 12) => ({
    initial: { opacity: 0, y: reduce ? 0 : y, filter: reduce ? 'none' : 'none' },
    animate: { opacity: 1, y: 0, filter: 'none' },
    transition: { duration: reduce ? 0.3 : 0.3, ease: EASE, delay: s * scale },
  })
  const answersAt = 1.6 + r.lines.length * LINE_GAP + 0.6
  const endAt = answersAt + 1 + r.answers.length * 0.5

  const proceed = async () => {
    setBusy(true)
    setError(null)
    try {
      await onContinue()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <motion.section data-testid="twist-reveal" exit={{ opacity: 0, transition: { duration: 0.3 } }} className="pb-28 pt-12 sm:pt-16">
      <motion.div {...fade(0.3, 0)} className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className={EYEBROW}>The year turned</p>
        {room.sources.resolution === 'fallback' && <OfflineLabel />}
      </motion.div>
      {twist && (
        <motion.p {...fade(0.8)} className="mt-5 text-[clamp(2rem,8vw,3rem)] leading-[1.08] text-accent">
          {twist.title}
        </motion.p>
      )}
      <div className="mt-8 space-y-3" data-testid="twist-lines">
        {r.lines.map((line, i) => (
          <motion.p key={i} {...fade(1.6 + i * LINE_GAP, 8)} className="text-[1.3rem] leading-snug text-fg/90 sm:text-[1.45rem]">
            {line}
          </motion.p>
        ))}
      </div>
      <motion.footer {...fade(answersAt - 0.5, 0)} className="mt-3 text-[0.82rem] text-fg-2">
        — {hostName}
      </motion.footer>

      <motion.div {...fade(answersAt, 0)} className="mt-14">
        <p className="mb-3 text-[0.82rem] text-fg-2">What each of you saw</p>
        <ul className="divide-y divide-line border-y border-line">
          {r.answers.map((a, i) => (
            <motion.li key={a.player_id} {...fade(answersAt + 0.4 + i * 0.5, 6)} data-testid="twist-answer" className="py-4">
              <p className="text-[0.82rem] text-fg-2">
                <span className="text-fg/80">{a.name}</span> · {a.role}
              </p>
              <p className="mt-1 text-[1.15rem] leading-snug text-fg/85">“{a.text}”</p>
            </motion.li>
          ))}
        </ul>
      </motion.div>

      <motion.p {...fade(endAt, 6)} className="mt-12 text-[1.35rem] leading-snug text-fg">
        Last light: each of you will write {withArticle(room.gift_name)} for someone else.
      </motion.p>

      <motion.div {...fade(endAt + 0.6, 0)} data-testid="twist-reveal-end" className="mt-8">
        {room.you.is_host ? (
          <>
            <button type="button" onClick={proceed} disabled={busy} className={EMBER_BUTTON}>
              {busy ? 'Turning the page…' : 'Continue'}
              <span aria-hidden className="transition-transform duration-500 ease-glow group-enabled:group-hover:translate-x-1">→</span>
            </button>
            {error && (
              <p role="alert" className="mt-4 text-lg text-accent/85">
                {error}
              </p>
            )}
          </>
        ) : (
          <motion.p
            animate={{ opacity: reduce ? 0.8 : [0.5, 1, 0.5] }}
            transition={reduce ? undefined : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
            className="text-[1.3rem] text-fg/70"
          >
            Waiting for {host?.name ?? 'the host'}…
          </motion.p>
        )}
      </motion.div>
    </motion.section>
  )
}
