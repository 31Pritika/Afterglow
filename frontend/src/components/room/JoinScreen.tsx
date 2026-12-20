import { motion, useReducedMotion, type Variants } from 'framer-motion'
import { useState } from 'react'
import { joinRoom, type Creds, type PublicRoomView } from '../../lib/api'
import { EASE, EMBER_BUTTON, EYEBROW, NAME_INPUT, hostShortName } from './ui'

type Props = { room: PublicRoomView; onJoined: (creds: Creds) => void }

/** The invitation: a teaser of the evening and one field. */
export default function JoinScreen({ room, onJoined }: Props) {
  const reduce = useReducedMotion()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: reduce ? 0.05 : 0.35, delayChildren: 0.2 } } }
  const rise: Variants = {
    hidden: { opacity: 0, y: reduce ? 0 : 16, filter: reduce ? 'none' : 'none' },
    show: { opacity: 1, y: 0, filter: 'none', transition: { duration: reduce ? 0.3 : 0.3, ease: EASE } },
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
      className="flex min-h-[calc(100svh-6rem)] flex-col justify-center pb-16"
    >
      <motion.p variants={rise} className={EYEBROW}>You’re invited</motion.p>
      <motion.h1
        variants={rise}
        className="headline mt-5 text-[clamp(3rem,12vw,6rem)]"
      >
        {room.title}
      </motion.h1>
      <motion.p variants={rise} className="mt-6 text-[1.3rem] font-medium leading-[1.2] tracking-[-0.02em] text-fg">
        {room.tagline}
      </motion.p>
      <motion.p variants={rise} className="mt-4 max-w-[34rem] text-[1rem] leading-[1.6] text-fg-2">
        {room.premise}
      </motion.p>
      <motion.p variants={rise} className="mt-6 border-t border-line pt-4 text-[0.88rem] text-fg-2">
        Hosted by {hostShortName(room.host_name)} · {room.player_count} here already
      </motion.p>

      <motion.div variants={rise} className="mt-12">
        {room.joinable ? (
          <form onSubmit={submit} className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <label className="block flex-1">
              <span className="text-[0.82rem] text-fg-2">Your name</span>
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setError(null)
                }}
                maxLength={24}
                autoComplete="given-name"
                placeholder="What should everyone call you?"
                className={NAME_INPUT}
              />
            </label>
            <button type="submit" disabled={!name.trim() || busy} className={`${EMBER_BUTTON} self-start sm:self-auto`}>
              {busy ? 'Joining…' : 'Join'}
              <span aria-hidden className="transition-transform duration-200 group-enabled:group-hover:translate-x-0.5">→</span>
            </button>
          </form>
        ) : (
          <p className="text-[1.1rem] text-fg">
            This room can’t take anyone new. The evening is full or has already begun.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-5 text-[1rem] text-accent">
            {error}
          </p>
        )}
      </motion.div>
    </motion.section>
  )
}
