import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Wordmark, { FRAME } from '../components/day/Wordmark'
import Dusk from '../components/room/Dusk'
import DecoyVote from '../components/room/DecoyVote'
import GatherStage from '../components/room/GatherStage'
import GuestLobby from '../components/room/GuestLobby'
import HostLobby from '../components/room/HostLobby'
import JoinScreen from '../components/room/JoinScreen'
import ReconnectingHint from '../components/room/ReconnectingHint'
import Reveal from '../components/room/Reveal'
import RoleReveal from '../components/room/RoleReveal'
import ThinkingScene from '../components/room/ThinkingScene'
import TwistReveal from '../components/room/TwistReveal'
import TwistStage from '../components/room/TwistStage'
import GiftStage from '../components/room/GiftStage'
import FinaleScreen from '../components/room/FinaleScreen'
import { useRoom } from '../hooks/useRoom'
import LanternSky from '../sky/LanternSky'
import GlowStage from '../components/sorting/GlowStage'
import PersonalStage from '../components/sorting/PersonalStage'
import QuestionsStage from '../components/sorting/QuestionsStage'
import SortingFinale from '../components/sorting/SortingFinale'
import SortingReveal from '../components/sorting/SortingReveal'
import {
  advanceRoom,
  answerPersonal,
  answerQuestion,
  continueRoom,
  makePromise,
  sendPredictions,
  startRoom,
  submitAnswer,
  type Creds,
} from '../lib/api'
import { loadCreds, markRoleSeen, roleSeen, saveCreds } from '../lib/identity'
import { setRoomAmbience } from '../lib/sound'
import { useTheme } from '../lib/theme'
import SoundToggle from '../components/SoundToggle'

export default function RoomPage() {
  const code = (useParams().code ?? '').toUpperCase()
  const [creds, setCreds] = useState<Creds | null>(() => loadCreds(code))
  const [revealDone, setRevealDone] = useState(() => roleSeen(code))
  const { view, reconnecting, missing, refresh } = useRoom(code, creds)

  // Day → night: the host arrives from /create with { dusk }, a guest dims the page by joining.
  // The flag is cleared from history so a reload lands straight in the night.
  const location = useLocation()
  const navigate = useNavigate()
  const [dusk, setDusk] = useState(() => Boolean((location.state as { dusk?: boolean } | null)?.dusk))
  useEffect(() => {
    if ((location.state as { dusk?: boolean } | null)?.dusk) navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate])
  const endDusk = useCallback(() => setDusk(false), [])
  const inside = view?.kind === 'player'
  const night = !missing && (inside || (view === null && creds !== null) || dusk)
  useTheme(night ? 'night' : 'day')
  useEffect(() => {
    setRoomAmbience(inside)
    return () => setRoomAmbience(false)
  }, [inside])

  const onJoined = (c: Creds) => {
    saveCreds(code, c)
    setDusk(true)
    setCreds(c)
    refresh(c)
  }

  const finishReveal = useCallback(() => {
    markRoleSeen(code)
    setRevealDone(true)
  }, [code])

  // Each action posts, then polls at once so every screen moves on together.
  const act = (call: (c: Creds) => Promise<unknown>) => async () => {
    if (!creds) return
    await call(creds)
    refresh()
  }
  const begin = act((c) => startRoom(code, c))
  const advance = act((c) => advanceRoom(code, c))
  const proceed = act((c) => continueRoom(code, c))
  const submit = (value: string) => act((c) => submitAnswer(code, c, value))()
  const answer = (q: number, o: number) => act((c) => answerQuestion(code, c, q, o))()
  const personal = (o: number) => act((c) => answerPersonal(code, c, o))()
  const predict = (g: Record<string, number>) => act((c) => sendPredictions(code, c, g))()
  const promise = (p: number, to: string) => act((c) => makePromise(code, c, p, to))()

  let screen: React.ReactNode = null
  if (missing) {
    screen = (
      <section key="missing" className="flex min-h-[calc(100svh-6rem)] flex-col justify-center pb-16">
        <p className="headline text-[clamp(2.4rem,8vw,4rem)]">There’s no room called {code}.</p>
        <p className="mt-4 text-[1rem] text-fg-2">Check the code with whoever invited you.</p>
        <Link to="/" className="mt-8 self-start text-[0.95rem] text-fg underline decoration-line underline-offset-4 hover:decoration-fg">
          Back to Afterglow
        </Link>
      </section>
    )
  } else if (view?.kind === 'public') {
    screen = <JoinScreen key="join" room={view} onJoined={onJoined} />
  } else if (view?.phase === 'lobby') {
    if (view.you.is_host) screen = <HostLobby key="host" room={view} onBegin={begin} />
    else if (!revealDone && view.you.role) screen = <RoleReveal key="reveal" role={view.you.role} onDone={finishReveal} />
    else screen = <GuestLobby key="guest" room={view} />
  } else if (view?.sorting) {
    const s = view.sorting
    if (view.phase === 'finale' && s.finale) screen = <SortingFinale key="finale" room={view} />
    else if (view.phase === 'reveal' && s.reveal)
      screen = <SortingReveal key={`sorting-${s.reveal.index}`} room={view} onNext={proceed} />
    else if (view.phase === 'input' && s.step === 'questions')
      screen = <QuestionsStage key="questions" room={view} onAnswer={answer} onAdvance={advance} />
    else if (view.phase === 'input' && s.step === 'personal')
      screen = <PersonalStage key="personal" room={view} onPersonal={personal} onPredict={predict} onAdvance={advance} />
    else if (view.phase === 'input' && s.step === 'glow')
      screen = <GlowStage key="glow" room={view} onPromise={promise} onAdvance={advance} />
    else screen = <ThinkingScene key={`thinking-${s.step}`} room={view} />
  } else if (view) {
    const kind = view.current_stage?.kind
    const at = view.stage_index
    if (view.phase === 'finale' && view.finale) screen = <FinaleScreen key="finale" room={view} />
    else if (view.phase === 'reveal' && view.reveal) screen = <Reveal key={`reveal-${at}`} room={view} onContinue={proceed} />
    else if (view.phase === 'reveal' && view.twist_reveal)
      screen = <TwistReveal key={`reveal-${at}`} room={view} onContinue={proceed} />
    else if (view.phase === 'input' && kind === 'gather')
      screen = <GatherStage key={`gather-${at}`} room={view} onSubmit={submit} onAdvance={advance} />
    else if (view.phase === 'input' && kind === 'decoy' && view.entries)
      screen = <DecoyVote key={`decoy-${at}`} room={view} onSubmit={submit} onAdvance={advance} />
    else if (view.phase === 'input' && kind === 'twist' && view.twist)
      screen = <TwistStage key={`twist-${at}`} room={view} onSubmit={submit} onAdvance={advance} />
    else if (view.phase === 'input' && kind === 'gift' && view.gift)
      screen = <GiftStage key={`gift-${at}`} room={view} onSubmit={submit} onAdvance={advance} />
    // thinking, or a moment between states: the host is writing
    else screen = <ThinkingScene key={`thinking-${at}-${view.twist ? 1 : 0}`} room={view} />
  }

  return (
    <>
      <LanternSky view={missing ? null : view} creds={creds} hidden={!night} />
      <div className={`relative z-10 min-h-[100svh] ${night ? '' : 'bg-bg'}`}>
        <header className={`${FRAME} flex items-center justify-between py-5 sm:py-7`}>
          <Wordmark />
          <div className="flex items-center gap-4">
            {inside && view.phase !== 'lobby' && (
              <span className="text-[0.82rem] text-fg-2 [font-variant-numeric:tabular-nums]">Room {code}</span>
            )}
            <SoundToggle ambience={inside} />
          </div>
        </header>
        <motion.main
          className={`${FRAME} ${night ? '' : 'border-t border-line'}`}
          initial={false}
          animate={{ opacity: dusk ? 0 : 1 }}
          transition={{ duration: dusk ? 0 : 0.3 }}
        >
          <div className="max-w-[40rem] lg:ml-[8.333%]">
            {/* Each new screen begins at the top: the reveal's first beat is there, not where you voted. */}
            <AnimatePresence mode="wait" onExitComplete={() => window.scrollTo({ top: 0 })}>
              {screen}
            </AnimatePresence>
          </div>
        </motion.main>
      </div>
      <ReconnectingHint show={reconnecting} />
      {dusk && <Dusk ready={inside} label={view?.kind === 'public' || !view ? (creds && !view ? 'Opening the room.' : 'Joining the room.') : view.you.is_host ? 'Opening the room.' : 'Joining the room.'} onDone={endDusk} />}
    </>
  )
}
