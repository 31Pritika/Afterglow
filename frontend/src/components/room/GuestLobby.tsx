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
      transition={{ duration: 0.3, ease: EASE }}
      className="pb-24 pt-10 sm:pt-16"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className={EYEBROW}>{room.experience.title}</p>
        {room.source === 'fallback' && <OfflineLabel />}
      </div>

      {room.you.role ? (
        <div className="mt-8 border-l border-line pl-5">
          <p className="text-[0.82rem] text-fg-2">Your role</p>
          <p data-testid="your-role" className="mt-2 text-[2rem] font-medium tracking-[-0.025em] leading-tight text-fg">
            {room.you.role.name}
          </p>
          <p className="mt-2 max-w-[30rem] text-[0.92rem] leading-relaxed text-fg-2">{room.you.role.description}</p>
        </div>
      ) : (
        <div className="mt-6">
          <p className="text-[clamp(2.1rem,8.4vw,3.3rem)] font-medium leading-[1.04] tracking-[-0.035em] text-fg">Your lantern is unlit.</p>
          <p className="mt-2 text-[0.92rem] text-fg-2">Four taps tonight decide its colour.</p>
        </div>
      )}

      <motion.p
        data-testid="waiting"
        className="mt-12 text-[1.05rem] text-fg-2"
      >
        Waiting for {host?.name ?? 'the host'} to begin…
      </motion.p>

      <div className="mt-10">
        <p className="mb-3 text-[0.82rem] text-fg-2">Who’s here</p>
        <PlayerList players={room.players} youId={room.you.id} />
      </div>
    </motion.section>
  )
}
