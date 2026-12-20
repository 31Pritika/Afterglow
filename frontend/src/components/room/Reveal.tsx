import { motion, useReducedMotion, type Transition } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import type { RoomView } from '../../lib/api'
import OfflineLabel from '../OfflineLabel'
import { EASE, EMBER_BUTTON, EYEBROW, hostShortName } from './ui'

type Props = { room: RoomView; onContinue: () => Promise<void> }

// Beat timing in seconds (reduced motion compresses it).
const CHRONICLE_AT = 7.4
const LINE_GAP = 1.5

const joinNames = (names: string[]) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/**
 * The reveal, in beats: the fake is unmasked, then who spotted it, the awards, and the chronicle
 * line by line. Timing lives in `at` (seconds); reduced motion compresses it.
 */
export default function Reveal({ room, onContinue }: Props) {
  const reduce = useReducedMotion()
  const r = room.reveal!
  const host = room.players.find((p) => p.is_host)
  const hostName = hostShortName(room.experience.host_name)
  const fake = r.entries.find((e) => e.is_fake)!
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const scale = reduce ? 0.12 : 1
  const at = (s: number, duration = 1.3): Transition => ({ duration: reduce ? 0.3 : duration, ease: EASE, delay: s * scale })
  const fade = (s: number, y = 14) => ({
    initial: { opacity: 0, y: reduce ? 0 : y, filter: reduce ? 'none' : 'none' },
    animate: { opacity: 1, y: 0, filter: 'none' },
    transition: at(s),
  })

  const lines = r.chronicle.lines
  const commentaryAt = CHRONICLE_AT + 0.9 + lines.length * LINE_GAP
  const endAt = commentaryAt + 1.2 + r.chronicle.commentary.length * 0.9

  // On a phone the chronicle starts below the fold: bring it up, once, as its beat begins.
  const chronicleRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const t = setTimeout(() => {
      const el = chronicleRef.current
      if (el && el.getBoundingClientRect().top > window.innerHeight * 0.55)
        el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    }, CHRONICLE_AT * scale * 1000)
    return () => clearTimeout(t)
  }, [reduce, scale])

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
    <motion.section data-testid="reveal-stage" exit={{ opacity: 0, transition: { duration: 0.3 } }} className="pb-28 pt-12 sm:pt-16">
      {/* Beat 1: the unmasking */}
      <motion.p {...fade(0.3, 0)} className={EYEBROW}>
        THE MOMENT THAT NEVER WAS
      </motion.p>
      <div className="relative mt-6">
        <motion.p
          data-testid="fake-entry"
          initial={{ opacity: 0, scale: reduce ? 1 : 0.97, filter: reduce ? 'none' : 'none' }}
          animate={{ opacity: 1, scale: 1, filter: 'none' }}
          transition={at(1.1, 2)}
          className="text-[clamp(1.8rem,7.5vw,2.8rem)] leading-[1.15] text-accent"
        >
          “{fake.text}”
        </motion.p>
        <motion.div
          aria-hidden
          className="mt-5 h-px origin-left bg-line"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={at(2.6, 1.6)}
        />
        <motion.p {...fade(3.1, 6)} className="mt-3 text-[0.85rem] text-fg-2">
          Invented by {hostName}. It never happened.
        </motion.p>
      </div>

      {/* Beat 2: who saw through it */}
      <motion.p data-testid="spotted" {...fade(4.4)} className="mt-14 text-[1.65rem] leading-snug text-fg">
        {r.spotted_by.length === 0
          ? 'Not one of you saw through it.'
          : r.spotted_by.length === room.players.length
            ? 'Every one of you saw through it.'
            : `${joinNames(r.spotted_by)} saw through it.`}
      </motion.p>

      {/* Beat 3: the awards */}
      {r.awards.length > 0 && (
        <ul className="mt-8 space-y-6" data-testid="awards">
          {r.awards.map((a, i) => (
            <motion.li key={a.title} {...fade(5.5 + i * 0.8)} data-testid="award" className="border-l border-accent/60 pl-5">
              <p className="text-[0.82rem] text-fg-2">{a.title}</p>
              <p className="mt-1.5 text-[1.45rem] leading-tight text-fg">{joinNames(a.names)}</p>
              <p className="mt-1 text-[0.85rem] text-fg-2">{a.line}</p>
            </motion.li>
          ))}
        </ul>
      )}

      {/* Beat 4: the chronicle, line by line */}
      <div ref={chronicleRef} className="mt-16 scroll-mt-8" data-testid="chronicle">
        <motion.div {...fade(CHRONICLE_AT, 0)} className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className={EYEBROW}>The chronicle</p>
          {room.sources.chronicle === 'fallback' && <OfflineLabel />}
        </motion.div>
        <div className="mt-6 space-y-3">
          {lines.map((line, i) => (
            <motion.p
              key={i}
              data-testid="chronicle-line"
              {...fade(CHRONICLE_AT + 0.9 + i * LINE_GAP, 8)}
              className="text-[1.32rem] leading-snug text-fg/90 sm:text-[1.45rem]"
            >
              {line}
            </motion.p>
          ))}
        </div>
        <motion.footer {...fade(commentaryAt - 0.4, 0)} className="mt-3 text-[0.82rem] text-fg-2">
          — {hostName}
        </motion.footer>
        <div className="mt-8 space-y-2">
          {r.chronicle.commentary.map((c, i) => (
            <motion.p key={i} {...fade(commentaryAt + i * 0.9, 6)} className="text-[1.12rem] text-accent/85">
              {c}
            </motion.p>
          ))}
        </div>
      </div>

      {/* Whose was whose */}
      <motion.div {...fade(endAt, 0)} className="mt-16">
        <p className="mb-3 text-[0.82rem] text-fg-2">Whose was whose</p>
        <ul className="divide-y divide-line border-y border-line">
          {r.entries.map((e) => (
            <li key={e.id} data-testid="reveal-entry" className="py-4">
              <p className={`text-[1.05rem] leading-snug ${e.is_fake ? ' text-accent/80' : 'text-fg/80'}`}>
                {e.text}
              </p>
              <p className="mt-1.5 text-[0.82rem] text-fg-2">
                <span className={e.is_fake ? 'text-accent/70' : 'text-fg/70'}>{e.is_fake ? `${e.author} (invented)` : e.author}</span>
                {e.voters.length > 0 && ` · ${e.is_fake ? 'spotted by' : 'suspected by'} ${joinNames(e.voters)}`}
              </p>
            </li>
          ))}
        </ul>
      </motion.div>

      <motion.div {...fade(endAt + 0.6, 0)} data-testid="reveal-end" className="mt-12">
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
            data-testid="waiting-host"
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
