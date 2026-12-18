import { AnimatePresence } from 'framer-motion'
import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Atmosphere from '../components/Atmosphere'
import GuestLobby from '../components/room/GuestLobby'
import HostLobby from '../components/room/HostLobby'
import JoinScreen from '../components/room/JoinScreen'
import ReconnectingHint from '../components/room/ReconnectingHint'
import RoleReveal from '../components/room/RoleReveal'
import StageOpening from '../components/room/StageOpening'
import { useRoom } from '../hooks/useRoom'
import { startRoom, type Creds } from '../lib/api'
import { loadCreds, markRoleSeen, roleSeen, saveCreds } from '../lib/identity'

export default function RoomPage() {
  const code = (useParams().code ?? '').toUpperCase()
  const [creds, setCreds] = useState<Creds | null>(() => loadCreds(code))
  const [revealDone, setRevealDone] = useState(() => roleSeen(code))
  const { view, reconnecting, missing, refresh } = useRoom(code, creds)

  const onJoined = (c: Creds) => {
    saveCreds(code, c)
    setCreds(c)
    refresh(c)
  }

  const finishReveal = useCallback(() => {
    markRoleSeen(code)
    setRevealDone(true)
  }, [code])

  const begin = async () => {
    if (!creds) return
    await startRoom(code, creds)
    refresh()
  }

  let screen: React.ReactNode = null
  if (missing) {
    screen = (
      <section key="missing" className="flex min-h-[calc(100svh-5rem)] flex-col justify-center pb-16">
        <p className="font-display text-[2rem] font-light text-parchment">There’s no room called {code}.</p>
        <p className="mt-3 text-parchment-dim">Check the code with whoever invited you.</p>
        <Link to="/" className="mt-8 text-sm text-ember-glow/80 underline decoration-ember/40 underline-offset-4">
          Back to AFTERGLOW
        </Link>
      </section>
    )
  } else if (view?.kind === 'public') {
    screen = <JoinScreen key="join" room={view} onJoined={onJoined} />
  } else if (view?.phase === 'lobby') {
    if (view.you.is_host) screen = <HostLobby key="host" room={view} onBegin={begin} />
    else if (!revealDone) screen = <RoleReveal key="reveal" role={view.you.role} onDone={finishReveal} />
    else screen = <GuestLobby key="guest" room={view} />
  } else if (view) {
    screen = <StageOpening key={`stage-${view.stage_index}`} room={view} />
  }

  return (
    <>
      <Atmosphere embers={8} />
      <main className="relative z-10 mx-auto min-h-[100svh] w-full max-w-[42rem] px-6 sm:px-8">
        <nav className="flex items-center justify-between pt-6 sm:pt-8">
          <Link to="/" className="flex items-center gap-3" aria-label="AFTERGLOW home">
            <span className="h-1.5 w-1.5 rounded-full bg-ember shadow-[0_0_12px_2px_rgba(232,147,58,0.7)]" />
            <span className="text-[0.72rem] font-medium tracking-[0.42em] text-parchment/85">AFTERGLOW</span>
          </Link>
          {view?.kind === 'player' && view.phase !== 'lobby' && (
            <span className="text-[0.72rem] tracking-[0.32em] text-parchment/40">{code}</span>
          )}
        </nav>
        <AnimatePresence mode="wait">{screen}</AnimatePresence>
      </main>
      <ReconnectingHint show={reconnecting} />
    </>
  )
}
