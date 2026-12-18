import { motion, useReducedMotion, type Variants } from 'framer-motion'
import { useState } from 'react'
import { joinRoom, type Creds, type PublicRoomView } from '../../lib/api'
import { EASE, EMBER_BUTTON, EYEBROW, hostShortName } from './ui'

type Props = { room: PublicRoomView; onJoined: (creds: Creds) => void }

/** The invitation: a teaser of the evening and one field. */
export default function JoinScreen({ room, onJoined }: Props) {
  const reduce = useReducedMotion()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: reduce ? 0.05 : 0.35, delayChildren: 0.2 } } }
  const rise: Variants = {
    hidden: { opacity: 0, y: reduce ? 0 : 16, filter: reduce ? 'none' : 'blur(5px)' },
    show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: reduce ? 0.3 : 1.2, ease: EASE } },
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      onJoined(await joinRoom(room.code, name.trim()))
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <motion.section
      data-testid="join"
      variants={stagger}
      initial="hidden"
      animate="show"
      className="flex min-h-[calc(100svh-5rem)] flex-col justify-center pb-16"
    >
      <motion.p variants={rise} className={EYEBROW}>YOU’RE INVITED</motion.p>
      <motion.h1
        variants={rise}
        className="mt-6 font-display text-[clamp(2.7rem,11vw,5rem)] font-light leading-[1] tracking-[-0.01em] text-parchment"
      >
        {room.title}
      </motion.h1>
      <motion.p variants={rise} className="mt-4 font-display text-[1.25rem] italic leading-snug text-ember-glow/85">
        {room.tagline}
      </motion.p>
      <motion.div variants={rise} className="mt-8 h-px w-14 bg-ember/70" />
      <motion.p variants={rise} className="mt-7 max-w-[34rem] text-[0.98rem] leading-relaxed text-parchment/75">
        {room.premise}
      </motion.p>
      <motion.p variants={rise} className="mt-4 text-[0.85rem] text-parchment-dim">
        Hosted by {hostShortName(room.host_name)} · {room.player_count} here already
      </motion.p>

      <motion.div variants={rise} className="mt-12">
        {room.joinable ? (
          <form onSubmit={submit} className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <label className="block flex-1">
              <span className="text-[0.68rem] tracking-[0.32em] text-parchment/45">YOUR NAME</span>
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setError(null)
                }}
                maxLength={24}
                autoComplete="given-name"
                placeholder="What should everyone call you?"
                className="mt-2 block w-full border-b border-parchment/20 bg-transparent pb-3 font-display text-[1.4rem] text-parchment caret-ember outline-none transition-colors duration-500 placeholder:italic placeholder:text-parchment/25 focus:border-ember"
              />
            </label>
            <button type="submit" disabled={!name.trim() || busy} className={`${EMBER_BUTTON} self-start sm:self-auto`}>
              {busy ? 'Joining…' : 'Join'}
              <span aria-hidden className="transition-transform duration-500 ease-glow group-enabled:group-hover:translate-x-1">→</span>
            </button>
          </form>
        ) : (
          <p className="font-display text-xl italic text-parchment/70">
            This room can’t take anyone new — the evening is full or has already begun.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-5 font-display text-lg italic text-ember-glow/85">
            {error}
          </p>
        )}
      </motion.div>
    </motion.section>
  )
}
