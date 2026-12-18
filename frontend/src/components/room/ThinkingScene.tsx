import type { RoomView } from '../../lib/api'
import WritingScene from '../WritingScene'
import { hostShortName } from './ui'

/** Between stages, while the host writes: the /create writing feel, with stage-specific lines. */
export default function ThinkingScene({ room }: { room: RoomView }) {
  const host = hostShortName(room.experience.host_name)
  const lines =
    room.stage_index === 0
      ? [
          'Reading every lantern you handed over…',
          'Listening for how each of you tells a story…',
          'Writing one moment that never happened…',
          'Making it sound exactly like you…',
          'Slipping it in among the rest…',
        ]
      : [
          'Counting the votes…',
          'Finding out who saw through it…',
          'Unmasking the moment that never was…',
          `Writing your year down, in ${host}’s own hand…`,
        ]
  return (
    <div className="pt-4">
      <WritingScene lines={lines} eyebrow={`${host.toUpperCase()} IS WRITING`} testId="thinking" />
    </div>
  )
}
