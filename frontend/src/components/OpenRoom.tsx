import { motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createRoom } from '../lib/api'
import { saveCreds } from '../lib/identity'
import { GRID } from './day/Wordmark'
import { EMBER_BUTTON, NAME_INPUT } from './room/ui'

const EASE = [0.22, 1, 0.36, 1] as const

/** The last beat of the experience reveal: the host's name, then the room opens. */
export default function OpenRoom({ packageId }: { packageId: string }) {
  const reduce = useReducedMotion()
  const [name, setName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const inView = {
    initial: { opacity: 0, y: reduce ? 0 : 14 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: '-10%' },
    transition: { duration: 0.3, ease: EASE },
  }

  const openRoom = async () => {
    if (!name.trim() || pending) return
    setPending(true)
    setError(null)
    try {
      const { code, player_id, token } = await createRoom(packageId, name.trim())
      saveCreds(code, { player_id, token })
      navigate(`/r/${code}`, { state: { dusk: true } }) // the room opens with day dimming to night
    } catch (e) {
      setError((e as Error).message)
      setPending(false)
    }
  }

  return (
    <motion.section {...inView} className={`${GRID} gap-y-6 border-t border-line pb-28 pt-10 sm:pt-14`}>
      <h2 className="col-span-4 text-[0.88rem] text-fg-2 md:col-span-3">The room</h2>
      <div className="col-span-4 md:col-span-9">
        <p className="text-[clamp(2rem,5vw,3.4rem)] font-medium leading-[1] tracking-[-0.04em]">Ready when you are.</p>
        <p className="mt-3 max-w-[32rem] text-[0.98rem] leading-[1.55] text-fg-2">
          Opening the room gives you a code and a link to send. The page turns to night.
        </p>
        <form
          className="mt-8 flex max-w-[40rem] flex-col gap-6 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault()
            void openRoom()
          }}
        >
          <label className="block flex-1">
            <span className="text-[0.82rem] text-fg-2">Your name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={24}
              autoComplete="given-name"
              placeholder="What should everyone call you?"
              className={NAME_INPUT}
            />
          </label>
          <button type="submit" disabled={!name.trim() || pending} className={`${EMBER_BUTTON} self-start sm:self-auto`}>
            {pending ? 'Opening…' : 'Open the room'}
            <span aria-hidden className="transition-transform duration-200 group-enabled:group-hover:translate-x-0.5">→</span>
          </button>
        </form>
        {error && (
          <p role="alert" className="mt-5 text-[1rem] text-accent">
            {error}
          </p>
        )}
      </div>
    </motion.section>
  )
}
