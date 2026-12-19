import { motion, useReducedMotion } from 'framer-motion'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { RoomView } from '../../lib/api'
import { downloadPng, slug } from '../../lib/snapshot'
import OfflineLabel from '../OfflineLabel'
import { EASE, EMBER_BUTTON, EYEBROW, QUIET_BUTTON } from '../room/ui'
import SortingKeepsake from './SortingKeepsake'

/** The finale: lanterns gather in their colours, a thread for every promise, then the keepsake. */
export default function SortingFinale({ room }: { room: RoomView }) {
  const reduce = useReducedMotion()
  const f = room.sorting!.finale!
  const card = useRef<HTMLElement>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const offline = room.sources.identity === 'fallback'
  const best = f.guessers[0]

  // The sky draws one thread per promise from 2.6s, 1.6s apart; the words wait for the last of them.
  const scale = reduce ? 0.1 : 1
  const cardAt = (2.6 + f.promises.length * 1.6 + 0.8) * scale
  const fade = (s: number, y = 14) => ({
    initial: { opacity: 0, y: reduce ? 0 : y, filter: reduce ? 'none' : 'blur(6px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    transition: { duration: reduce ? 0.3 : 1.6, ease: EASE, delay: s },
  })

  const save = async () => {
    if (!card.current || saving) return
    setSaving(true)
    setError(null)
    try {
      await downloadPng(card.current, `afterglow-${slug(f.keepsake_name)}.png`)
    } catch {
      setError('The keepsake wouldn’t save. Try a screenshot instead?')
    } finally {
      setSaving(false)
    }
  }

  const link = `${window.location.origin}/k/${room.code}`
  const share = `We lit our lanterns tonight and kept one burning for you. We’re “${f.identity_name}” — come and see: ${link}`

  return (
    <motion.section data-testid="finale" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1 }} className="pb-28">
      <div className="flex min-h-[calc(100svh-5rem)] flex-col justify-end pb-[18svh]">
        <motion.div {...fade(0.4 * scale, 0)} className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className={EYEBROW}>THE LAST LIGHT</p>
          {offline && <OfflineLabel />}
        </motion.div>
        <motion.h1 {...fade(0.9 * scale)} className="mt-4 font-display text-[clamp(2.6rem,11vw,4.6rem)] font-light leading-[1.02] text-parchment">
          {f.identity_name}
        </motion.h1>
        <motion.p {...fade(1.8 * scale, 8)} className="mt-4 font-display text-[1.35rem] italic text-ember-glow/85">
          Look up. Every promise is a thread.
        </motion.p>
      </div>

      <motion.div {...fade(cardAt, 24)}>
        {best && best.right > 0 && (
          <p data-testid="best-guesser" className="mb-6 font-display text-[1.15rem] italic text-parchment/70">
            Knew you best: {best.name}, {best.right} of {best.total}.
          </p>
        )}
        <SortingKeepsake ref={card} f={f} offline={offline} />
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={save} disabled={saving} className={EMBER_BUTTON}>
            {saving ? 'Sealing the keepsake…' : 'Save keepsake'}
          </button>
          <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer" className={QUIET_BUTTON}>
            Light a lantern for someone who couldn’t join
          </a>
          <Link to="/" className={QUIET_BUTTON}>
            New experience
          </Link>
        </div>
        {error && (
          <p role="alert" className="mt-4 font-display text-lg italic text-ember-glow/85">
            {error}
          </p>
        )}
      </motion.div>
    </motion.section>
  )
}
