import { AnimatePresence, motion } from 'framer-motion'
import type { RoomView } from '../../lib/api'
import AnswerForm from './AnswerForm'
import SkipWaiting from './SkipWaiting'
import StageHeader from './StageHeader'
import Sealed from './Sealed'
import { hostShortName } from './ui'

type Props = { room: RoomView; onSubmit: (value: string) => Promise<void>; onAdvance: () => Promise<void> }

/** Stage I: everyone privately writes one thing. Then names light up as the others finish. */
export default function GatherStage({ room, onSubmit, onAdvance }: Props) {
  const stage = room.current_stage!
  const host = hostShortName(room.experience.host_name)
  const mine = room.your_submission

  return (
    <motion.section data-testid="gather" exit={{ opacity: 0, transition: { duration: 0.3 } }} className="pb-24 pt-10 sm:pt-14">
      <StageHeader room={room} />
      <AnimatePresence mode="wait">
        {mine === null ? (
          <AnswerForm
            key="write"
            id="gather-answer"
            label={stage.prompt}
            note={`Only ${host} will read it, for now.`}
            placeholder={stage.placeholder}
            max={240}
            onSubmit={onSubmit}
          />
        ) : (
          <Sealed key="wait" testId="gather-waiting" title="Your lantern is lit." text={mine} room={room} />
        )}
      </AnimatePresence>
      <SkipWaiting room={room} onAdvance={onAdvance} />
    </motion.section>
  )
}
