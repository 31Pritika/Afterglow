import { motion, useReducedMotion } from 'framer-motion'
import { useState } from 'react'
import type { RoomView } from '../../lib/api'
import OfflineLabel from '../OfflineLabel'
import PlayerList from './PlayerList'
import { EASE, EMBER_BUTTON, EYEBROW, QUIET_BUTTON } from './ui'

type Props = { room: RoomView; onBegin: () => Promise<void> }

export default function HostLobby({ room, onBegin }: Props) {
  const reduce = useReducedMotion()
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const link = `${window.location.origin}/r/${room.code}`
  const message = `Come celebrate with me tonight — “${room.experience.title}”. Wherever you are, join from your phone: ${link}`
  const canBegin = room.players.length >= 2

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      window.prompt('Copy this invite link', link)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2200)
  }

  const begin = async () => {
    setBusy(true)
    setError(null)
    try {
      await onBegin()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <motion.section
      data-testid="host-lobby"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.9 }}
      className="pb-24 pt-10 sm:pt-16"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className={EYEBROW}>THE ROOM IS OPEN</p>
        {room.source === 'fallback' && <OfflineLabel />}
      </div>
      <p className="mt-5 font-display text-[1.6rem] font-light leading-tight text-parchment sm:text-[2rem]">
        {room.experience.title}
      </p>

      <div className="mt-10">
        <p className="text-[0.68rem] tracking-[0.32em] text-parchment/40">ROOM CODE</p>
        <motion.p
          data-testid="room-code"
          aria-label={`Room code ${room.code.split('').join(' ')}`}
          initial={{ opacity: 0, letterSpacing: reduce ? '0.28em' : '0.6em' }}
          animate={{ opacity: 1, letterSpacing: '0.28em' }}
          transition={{ duration: 1.6, ease: EASE }}
          className="mt-2 font-display text-[clamp(3.2rem,15vw,5.5rem)] font-light leading-none text-ember-glow [font-variant-numeric:lining-nums] [text-shadow:0_0_40px_rgba(232,147,58,0.35)]"
        >
          {room.code}
        </motion.p>
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" onClick={copy} className={QUIET_BUTTON}>
          {copied ? 'Copied — send it anywhere' : 'Copy invite link'}
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noreferrer"
          className={QUIET_BUTTON}
        >
          Share on WhatsApp
        </a>
      </div>

      <div className="mt-14">
        <div className="mb-3 flex items-baseline justify-between">
          <p className="text-[0.68rem] tracking-[0.32em] text-parchment/40">AROUND THE FIRE</p>
          <p className="text-[0.78rem] text-parchment/40">{room.players.length} of 8</p>
        </div>
        <PlayerList players={room.players} youId={room.you.id} />
        {!canBegin && (
          <motion.p
            animate={{ opacity: reduce ? 0.6 : [0.35, 0.75, 0.35] }}
            transition={reduce ? undefined : { duration: 3, repeat: Infinity, ease: 'easeInOut' }}
            className="mt-5 font-display text-[1.1rem] italic text-parchment/60"
          >
            Waiting for someone to step in from the cold…
          </motion.p>
        )}
      </div>

      <div className="mt-12">
        <button type="button" onClick={begin} disabled={!canBegin || busy} className={EMBER_BUTTON}>
          {busy ? 'Lighting the lanterns…' : 'Begin'}
          <span aria-hidden className="transition-transform duration-500 ease-glow group-enabled:group-hover:translate-x-1">→</span>
        </button>
        {error && (
          <p role="alert" className="mt-4 font-display text-lg italic text-ember-glow/85">
            {error}
          </p>
        )}
      </div>
    </motion.section>
  )
}
