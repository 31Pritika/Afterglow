import { useSoundPrefs } from '../lib/sound'

const BTN =
  'inline-flex h-9 items-center gap-2 rounded-xl border border-line px-3 text-[0.82rem] text-fg-2 transition-colors duration-200 hover:border-fg/50 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

/** Small, quiet controls: sound on/off everywhere, and (in rooms) the fireplace. Remembered. */
export default function SoundToggle({ ambience = false }: { ambience?: boolean }) {
  const p = useSoundPrefs()
  return (
    <div data-no-spark className="flex items-center gap-2">
      {ambience && p.sound && (
        <button type="button" data-testid="ambience-toggle" aria-pressed={p.ambience} onClick={p.toggleAmbience} className={BTN}>
          <FireMark lit={p.ambience} />
          <span className="hidden sm:inline">Fire</span>
          <span className="sr-only">{p.ambience ? 'Fireplace on' : 'Fireplace off'}</span>
        </button>
      )}
      <button type="button" data-testid="sound-toggle" aria-pressed={p.sound} onClick={p.toggleSound} className={BTN}>
        <SpeakerMark on={p.sound} />
        <span className="hidden sm:inline">{p.sound ? 'Sound on' : 'Sound off'}</span>
        <span className="sr-only sm:hidden">{p.sound ? 'Sound on' : 'Sound off'}</span>
      </button>
    </div>
  )
}

function SpeakerMark({ on }: { on: boolean }) {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 6.2h2.2L8 3.4v9.2L4.7 9.8H2.5z" fill="currentColor" fillOpacity="0.15" />
      {on ? (
        <>
          <path d="M10.4 6.1c.7.6.7 3.2 0 3.8" />
          <path d="M12.3 4.4c1.6 1.5 1.6 5.7 0 7.2" />
        </>
      ) : (
        <path d="M10.6 6.2l3 3.6M13.6 6.2l-3 3.6" />
      )}
    </svg>
  )
}

function FireMark({ lit }: { lit: boolean }) {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path
        d="M8 2.2c.4 2-1.9 3-1.9 5.2 0 .9.5 1.5.9 1.8-.1-1.1.5-1.9 1.3-2.5.2 1.3 1.6 1.8 1.6 3.3A2 2 0 0 1 8 12a3.3 3.3 0 0 1-3.4-3.3C4.6 5.7 7.6 4.7 8 2.2z"
        fill={lit ? '#F5C56B' : 'none'}
        stroke={lit ? '#F5C56B' : 'currentColor'}
      />
      <path d="M3.5 13.8h9" />
    </svg>
  )
}
