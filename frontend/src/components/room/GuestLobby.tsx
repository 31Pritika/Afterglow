import { motion, useReducedMotion } from 'framer-motion'
import type { RoomView } from '../../lib/api'
import OfflineLabel from '../OfflineLabel'
import PlayerList from './PlayerList'
import { EASE, EYEBROW } from './ui'

export default function GuestLobby({ room }: { room: RoomView }) {
  const reduce = useReducedMotion()
  const host = room.players.find((p) => p.is_host)
  return (
    <motion.section
      data-testid="guest-lobby"
      initial={{ opacity: 0, y: reduce ? 0 : 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 1, ease: EASE }}
      className="pb-24 pt-10 sm:pt-16"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className={EYEBROW}>{room.experience.title.toUpperCase()}</p>
        {room.source === 'fallback' && <OfflineLabel />}
      </div>

      {room.you.role ? (
        <div className="mt-8 border-l border-ember/60 pl-5">
          <p className="text-[0.68rem] tracking-[0.32em] text-parchment/40">YOUR ROLE</p>
          <p data-testid="your-role" className="mt-2 font-display text-[2rem] leading-tight text-ember-glow">
            {room.you.role.name}
          </p>
          <p className="mt-2 max-w-[30rem] text-[0.92rem] leading-relaxed text-parchment-dim">{room.you.role.description}</p>
        </div>
      ) : (
        <div className="mt-8 border-l border-ember/60 pl-5">
          <p className="font-display text-[1.6rem] leading-tight text-parchment">Your lantern is unlit.</p>
          <p className="mt-2 text-[0.92rem] text-parchment-dim">Four taps tonight decide its colour.</p>
        </div>
      )}

      <motion.p
        data-testid="waiting"
        animate={{ opacity: reduce ? 0.85 : [0.55, 1, 0.55] }}
        transition={reduce ? undefined : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        className="mt-14 font-display text-[1.7rem] font-light italic leading-snug text-parchment"
      >
        Waiting for {host?.name ?? 'the host'} to begin…
      </motion.p>

      <div className="mt-10">
        <p className="mb-3 text-[0.68rem] tracking-[0.32em] text-parchment/40">AROUND THE FIRE</p>
        <PlayerList players={room.players} youId={room.you.id} />
      </div>
    </motion.section>
  )
}
