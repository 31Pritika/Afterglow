import { AnimatePresence } from 'framer-motion'
import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Atmosphere from '../components/Atmosphere'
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
      <Atmosphere embers={8} />
      <LanternSky view={missing ? null : view} creds={creds} />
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
        {/* Each new screen begins at the top: the reveal's first beat is there, not where you voted. */}
        <AnimatePresence mode="wait" onExitComplete={() => window.scrollTo({ top: 0 })}>
          {screen}
        </AnimatePresence>
      </main>
      <ReconnectingHint show={reconnecting} />
    </>
  )
}
