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
    <motion.section data-testid="gift" exit={{ opacity: 0, transition: { duration: 0.6 } }} className="pb-24 pt-10 sm:pt-14">
      <StageHeader room={room} compact />
      <motion.div
        data-testid="gift-target"
        data-target-id={gift.target_id}
        initial={{ opacity: 0, y: reduce ? 0 : 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0.3 : 1.4, ease: EASE, delay: reduce ? 0 : 1.3 }}
        className="mt-12"
      >
        <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">YOUR {gift.name.toUpperCase()} IS FOR</p>
        <p className="mt-3 font-display text-[clamp(2.6rem,12vw,4rem)] font-light leading-none text-ember-glow [text-shadow:0_0_40px_rgba(232,147,58,0.3)]">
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
