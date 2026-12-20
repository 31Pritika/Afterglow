import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect } from 'react'
import type { RoomView } from '../../lib/api'
import { skyBus } from '../../sky/bus'
import OfflineLabel from '../OfflineLabel'
import AnswerForm from './AnswerForm'
import Sealed from './Sealed'
import SkipWaiting from './SkipWaiting'
import StageHeader from './StageHeader'
import { EASE, hostShortName } from './ui'

type Props = { room: RoomView; onSubmit: (value: string) => Promise<void>; onAdvance: () => Promise<void> }

/** Stage III: the year turns. A surprise built from your real moments, and a question for your role. */
export default function TwistStage({ room, onSubmit, onAdvance }: Props) {
  const reduce = useReducedMotion()
  const twist = room.twist!
  const mine = room.your_submission
  const host = hostShortName(room.experience.host_name)

  // The twist lands: the whole sky shudders once.
  useEffect(() => {
    const t = setTimeout(() => skyBus.emit({ type: 'gust' }), reduce ? 0 : 1400)
    return () => clearTimeout(t)
  }, [reduce])

  return (
    <motion.section data-testid="twist" exit={{ opacity: 0, transition: { duration: 0.3 } }} className="pb-24 pt-10 sm:pt-14">
      <StageHeader room={room} compact />
      <motion.div
        initial={{ opacity: 0, y: reduce ? 0 : 14, filter: reduce ? 'none' : 'none' }}
        animate={{ opacity: 1, y: 0, filter: 'none' }}
        transition={{ duration: reduce ? 0.3 : 0.3, ease: EASE, delay: reduce ? 0 : 1.3 }}
        className="mt-12"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p data-testid="twist-title" className="text-[clamp(1.8rem,7.5vw,2.6rem)] leading-tight text-accent">
            {twist.title}
          </p>
          {room.sources.twist === 'fallback' && <OfflineLabel />}
        </div>
        <p data-testid="twist-event" className="mt-4 text-[1.25rem] leading-snug text-fg/90 sm:text-[1.35rem]">
          {twist.event}
        </p>
      </motion.div>
      <AnimatePresence mode="wait">
        {mine === null ? (
          <AnswerForm
            key="write"
            id="twist-answer"
            label={<span data-testid="twist-prompt">{twist.your_prompt}</span>}
            note={`You are ${room.you.role?.name ?? "here"}. Only ${host} sees this until the reveal.`}
            placeholder={room.current_stage?.placeholder ?? ''}
            max={240}
            delay={2.6}
            onSubmit={onSubmit}
          />
        ) : (
          <Sealed key="wait" testId="twist-waiting" title="Your answer is sealed." text={mine} room={room} />
        )}
      </AnimatePresence>
      <SkipWaiting room={room} onAdvance={onAdvance} />
    </motion.section>
  )
}
