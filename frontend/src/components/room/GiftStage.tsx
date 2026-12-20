import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { RoomView } from '../../lib/api'
import AnswerForm from './AnswerForm'
import Sealed from './Sealed'
import SkipWaiting from './SkipWaiting'
import StageHeader from './StageHeader'
import { EASE, withArticle } from './ui'

type Props = { room: RoomView; onSubmit: (value: string) => Promise<void>; onAdvance: () => Promise<void> }

/** Stage IV: one gift, for one person. A thread on the sky runs from your lantern to theirs. */
export default function GiftStage({ room, onSubmit, onAdvance }: Props) {
  const reduce = useReducedMotion()
  const gift = room.gift!
  const mine = room.your_submission

  return (
    <motion.section data-testid="gift" exit={{ opacity: 0, transition: { duration: 0.3 } }} className="pb-24 pt-10 sm:pt-14">
      <StageHeader room={room} compact />
      <motion.div
        data-testid="gift-target"
        data-target-id={gift.target_id}
        initial={{ opacity: 0, y: reduce ? 0 : 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0.3 : 0.3, ease: EASE, delay: reduce ? 0 : 1.3 }}
        className="mt-12"
      >
        <p className="text-[0.82rem] text-fg-2">Your {gift.name} is for</p>
        <p className="mt-3 text-[clamp(2.6rem,12vw,4rem)] leading-none text-accent">
          {gift.target_name}
        </p>
      </motion.div>
      <AnimatePresence mode="wait">
        {mine === null ? (
          <AnswerForm
            key="write"
            id="gift-answer"
            label={`Write ${withArticle(gift.name)} for ${gift.target_name}.`}
            note={room.current_stage?.prompt}
            placeholder={room.current_stage?.placeholder ?? ''}
            max={200}
            submitLabel="Send it"
            delay={2.2}
            onSubmit={onSubmit}
          />
        ) : (
          <Sealed key="wait" testId="gift-waiting" title={`Sealed, for ${gift.target_name}.`} text={mine} room={room} />
        )}
      </AnimatePresence>
      <SkipWaiting room={room} onAdvance={onAdvance} />
    </motion.section>
  )
}
