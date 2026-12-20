import { motion } from 'framer-motion'
import { useState } from 'react'
import type { RoomView } from '../../lib/api'
import OfflineLabel from '../OfflineLabel'
import PlayerList from './PlayerList'
import { EASE, EMBER_BUTTON, EYEBROW, QUIET_BUTTON } from './ui'

type Props = { room: RoomView; onBegin: () => Promise<void> }

export default function HostLobby({ room, onBegin }: Props) {
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const link = `${window.location.origin}/r/${room.code}`
  const message = `Come celebrate with me tonight: “${room.experience.title}”. Wherever you are, join from your phone: ${link}`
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
      transition={{ duration: 0.3 }}
      className="pb-24 pt-10 sm:pt-16"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className={EYEBROW}>The room is open</p>
        {room.source === 'fallback' && <OfflineLabel />}
      </div>
      <p className="mt-3 text-[1.25rem] font-medium tracking-[-0.02em] leading-tight text-fg-2">
        {room.experience.title}
      </p>

      <div className="mt-10 border-t border-line pt-5">
        <p className="text-[0.82rem] text-fg-2">Room code</p>
        <motion.p
          data-testid="room-code"
          aria-label={`Room code ${room.code.split('').join(' ')}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, ease: EASE }}
          className="mt-2 text-[clamp(3.2rem,15vw,5.5rem)] font-medium tracking-[0.01em] leading-none text-fg [font-variant-numeric:tabular-nums]"
        >
          {room.code}
        </motion.p>
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" onClick={copy} className={QUIET_BUTTON}>
          {copied ? 'Copied. Send it anywhere' : 'Copy invite link'}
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
          <p className="text-[0.82rem] text-fg-2">Who’s here</p>
          <p className="text-[0.82rem] text-fg-2">{room.players.length} of 8</p>
        </div>
        <PlayerList players={room.players} youId={room.you.id} />
        {!canBegin && (
          <p className="mt-4 text-[1rem] text-fg-2">Waiting for someone to join. Send them the link.</p>
        )}
      </div>

      <div className="mt-12">
        <button type="button" onClick={begin} disabled={!canBegin || busy} className={EMBER_BUTTON}>
          {busy ? 'Lighting the lanterns…' : 'Begin'}
          <span aria-hidden className="transition-transform duration-200 group-enabled:group-hover:translate-x-0.5">→</span>
        </button>
        {error && (
          <p role="alert" className="mt-4 text-[1rem] text-accent">
            {error}
          </p>
        )}
      </div>
    </motion.section>
  )
}
