import { motion, useReducedMotion } from 'framer-motion'
import { toPng } from 'html-to-image'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { RoomView } from '../../lib/api'
import OfflineLabel from '../OfflineLabel'
import KeepsakeCard from './KeepsakeCard'
import { EASE, EMBER_BUTTON, EYEBROW, QUIET_BUTTON } from './ui'

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'keepsake'

/** Fonts are embedded when they can be fetched; offline, the card still saves in system type. */
async function snapshot(node: HTMLElement) {
  const options = { pixelRatio: 2, backgroundColor: '#0f0b09', cacheBust: true }
  try {
    return await toPng(node, options)
  } catch {
    return await toPng(node, { ...options, skipFonts: true })
  }
}

/** The finale: the lanterns gather into one constellation, the gifts are drawn, then the keepsake. */
export default function FinaleScreen({ room }: { room: RoomView }) {
  const reduce = useReducedMotion()
  const f = room.finale!
  const card = useRef<HTMLElement>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The sky draws one thread per gift from 2.6s, 1.6s apart; the words wait for the last of them.
  const scale = reduce ? 0.1 : 1
  const cardAt = (2.6 + f.gifts.length * 1.6 + 0.8) * scale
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
      const url = await snapshot(card.current)
      const a = document.createElement('a')
      a.href = url
      a.download = `afterglow-${slug(f.finale_name)}.png`
      a.click()
    } catch {
      setError('The keepsake wouldn’t save. Try a screenshot instead?')
    } finally {
      setSaving(false)
    }
  }

  const share = `We just made “${f.finale_name}” together on AFTERGLOW: ${f.headline}. Gather your own people, wherever they are: ${window.location.origin}`

  return (
    <motion.section data-testid="finale" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1 }} className="pb-28">
      {/* Beat 1: look up. The constellation forms in the upper sky. */}
      <div className="flex min-h-[calc(100svh-5rem)] flex-col justify-end pb-[18svh]">
        <motion.div {...fade(0.4 * scale, 0)} className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className={EYEBROW}>THE LAST LIGHT</p>
          {room.sources.finale === 'fallback' && <OfflineLabel />}
        </motion.div>
        <motion.h1
          {...fade(0.9 * scale)}
          className="mt-4 font-display text-[clamp(2.6rem,11vw,4.6rem)] font-light leading-[1.02] text-parchment"
        >
          {f.finale_name}
        </motion.h1>
        <motion.p {...fade(1.8 * scale, 8)} className="mt-4 font-display text-[1.35rem] italic text-ember-glow/85">
          Look up. That’s all of you{f.gifts.length ? ', and every gift between you.' : '.'}
        </motion.p>
      </div>

      {/* Beat 2: the keepsake */}
      <motion.div {...fade(cardAt, 24)}>
        <KeepsakeCard ref={card} room={room} />
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={save} disabled={saving} className={EMBER_BUTTON}>
            {saving ? 'Sealing the keepsake…' : 'Save keepsake'}
          </button>
          <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer" className={QUIET_BUTTON}>
            Share on WhatsApp
          </a>
          <Link to="/" className={QUIET_BUTTON}>
            Start a new experience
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
