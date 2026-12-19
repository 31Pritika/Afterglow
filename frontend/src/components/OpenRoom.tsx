import { motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createRoom } from '../lib/api'
import { saveCreds } from '../lib/identity'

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
    transition: { duration: 1, ease: EASE },
  }

  const openRoom = async () => {
    if (!name.trim() || pending) return
    setPending(true)
    setError(null)
    try {
      const { code, player_id, token } = await createRoom(packageId, name.trim())
      saveCreds(code, { player_id, token })
      navigate(`/r/${code}`)
    } catch (e) {
      setError((e as Error).message)
      setPending(false)
    }
  }

  return (
    <motion.section {...inView} className="border-t border-parchment/10 pb-28 pt-16">
      <p className="font-display text-[1.9rem] font-light leading-tight text-parchment sm:text-[2.3rem]">
        Ready when you are.
      </p>
      <form
        className="mt-8 flex flex-col gap-6 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault()
          void openRoom()
        }}
      >
        <label className="block flex-1">
          <span className="text-[0.68rem] tracking-[0.32em] text-parchment/45">YOUR NAME</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            autoComplete="given-name"
            placeholder="What should everyone call you?"
            className="mt-2 block w-full border-b border-parchment/20 bg-transparent pb-3 font-display text-[1.4rem] text-parchment caret-ember outline-none transition-colors duration-500 placeholder:italic placeholder:text-parchment/25 focus:border-ember"
          />
        </label>
        <button
          type="submit"
          disabled={!name.trim() || pending}
          className="group inline-flex shrink-0 items-center justify-center gap-3 self-start rounded-full border border-ember bg-ember px-7 py-3.5 text-[0.95rem] font-medium text-ink shadow-[0_8px_40px_-8px_rgba(232,147,58,0.6)] transition-all duration-700 ease-glow enabled:hover:bg-ember-glow focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ember-glow disabled:cursor-not-allowed disabled:bg-transparent disabled:text-ember-glow/45 disabled:shadow-none sm:self-auto"
        >
          {pending ? 'Opening…' : 'Open the room'}
          <span aria-hidden className="transition-transform duration-500 ease-glow group-enabled:group-hover:translate-x-1">→</span>
        </button>
      </form>
      {error && (
        <motion.p
          role="alert"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="mt-6 font-display text-lg italic text-ember-glow/80"
        >
          {error}
        </motion.p>
      )}
    </motion.section>
  )
}
