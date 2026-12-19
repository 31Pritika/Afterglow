import type { RoomView } from '../../lib/api'
import WritingScene from '../WritingScene'
import { hostShortName } from './ui'

/** Between stages, while the host writes: the /create writing feel, with stage-specific lines. */
export default function ThinkingScene({ room }: { room: RoomView }) {
  const host = hostShortName(room.experience.host_name)
  if (room.sorting) {
    const SORTING: Record<string, string[]> = {
      questions: ['Reading every answer…', 'Finding where each of you is torn…', 'Writing one question, just for you…'],
      personal: [
        'Weighing every answer…',
        'Each lantern is choosing its colour…',
        'Writing something for you to say out loud…',
        'Checking who guessed right…',
      ],
      glow: ['Gathering every promise…', 'Drawing the threads between you…', 'Finding out who you are, together…', `Writing ${room.experience.finale_name}…`],
    }
    return (
      <div className="pt-4">
        <WritingScene lines={SORTING[room.sorting.step] ?? SORTING.personal} eyebrow={`${host.toUpperCase()} IS WRITING`} testId="thinking" />
      </div>
    )
  }
  const LINES: Record<number, string[]> = {
    0: [
      'Reading every lantern you handed over…',
      'Listening for how each of you tells a story…',
      'Writing one moment that never happened…',
      'Making it sound exactly like you…',
      'Slipping it in among the rest…',
    ],
    1: [
      'Counting the votes…',
      'Finding out who saw through it…',
      'Unmasking the moment that never was…',
      `Writing your year down, in ${host}’s own hand…`,
    ],
    3: [
      'Gathering every gift…',
      'Drawing the threads between you…',
      `Writing ${room.experience.finale_name}…`,
      'Sealing it for next year…',
    ],
  }
  const turning = [
    'Rereading every moment you shared…',
    'Looking for where your years crossed…',
    'Turning the year over…',
    'Writing a question for each of you…',
  ]
  const resolving = ['Reading what each of you saw…', 'Putting the pieces together…', `${host} is closing the twist…`]
  const lines = room.stage_index === 2 ? (room.twist ? resolving : turning) : (LINES[room.stage_index] ?? LINES[1])
  return (
    <div className="pt-4">
      <WritingScene lines={lines} eyebrow={`${host.toUpperCase()} IS WRITING`} testId="thinking" />
    </div>
  )
}
