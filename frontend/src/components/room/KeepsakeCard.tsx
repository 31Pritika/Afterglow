import { forwardRef, useEffect, useRef } from 'react'
import type { RoomView } from '../../lib/api'
import { HUES } from '../../sky/model'
import { paintKeepsakeSky } from '../../sky/keepsake'
import { hostShortName } from './ui'

const NUMERALS = ['I', 'II', 'III']

const dateOf = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/**
 * The keepsake: what the night left behind. Typography first, the constellation above it, every
 * gift exactly as it was written. This node is what "Save keepsake" turns into a PNG.
 */
const KeepsakeCard = forwardRef<HTMLElement, { room: RoomView }>(function KeepsakeCard({ room }, ref) {
  const f = room.finale!
  const host = hostShortName(room.experience.host_name)
  const skyRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = skyRef.current
    if (!canvas) return
    const lanterns = room.players.map((p, i) => ({ id: p.id, name: p.name, rgb: HUES[i % HUES.length].rgb }))
    const gifts = f.gifts.map((g) => ({ from: g.from_id, to: g.to_id }))
    const paint = () => paintKeepsakeSky(canvas, lanterns, gifts)
    paint()
    document.fonts?.ready.then(paint)
    const ro = new ResizeObserver(paint)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [room.players, f.gifts])

  return (
    <article
      ref={ref}
      data-testid="keepsake"
      className="relative overflow-hidden border border-ember/25 bg-[#120c09] px-7 pb-10 pt-8 text-parchment sm:px-12 sm:pb-12"
    >
      {/* a low ember glow, like the horizon of the sky it came from */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3"
        style={{ background: 'radial-gradient(ellipse at 50% 110%, rgba(232,147,58,0.16), rgba(138,63,23,0.06) 45%, transparent 70%)' }}
      />
      <div aria-hidden className="pointer-events-none absolute inset-2 border border-ember/10" />

      <div className="relative">
        <header className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <p className="text-[0.62rem] tracking-[0.42em] text-ember-glow/80">{f.finale_name.toUpperCase()}</p>
          <p data-testid="keepsake-date" className="shrink-0 text-[0.62rem] tracking-[0.3em] text-parchment/45">
            {dateOf(f.created_at).toUpperCase()}
          </p>
        </header>

        <canvas ref={skyRef} aria-hidden className="mt-4 block h-44 w-full sm:h-52" />

        <h2 data-testid="keepsake-headline" className="mt-4 font-display text-[clamp(2.1rem,8.5vw,3.1rem)] font-light leading-[1.04]">
          {f.headline}
        </h2>
        <div className="mt-5 h-px w-16 bg-ember/70" />
        <p data-testid="keepsake-story" className="mt-5 font-display text-[1.2rem] leading-[1.45] text-parchment/90 sm:text-[1.3rem]">
          {f.story.join(' ')}
        </p>

        <ol className="mt-9 space-y-3" data-testid="keepsake-highlights">
          {f.highlights.map((h, i) => (
            <li key={i} className="grid grid-cols-[2.2rem_1fr] items-baseline">
              <span className="font-display text-[1rem] italic text-ember-glow/80">{NUMERALS[i]}</span>
              <span className="text-[0.92rem] leading-snug text-parchment/80">{h}</span>
            </li>
          ))}
        </ol>

        {f.gifts.length > 0 && (
          <section className="mt-11">
            <p className="text-[0.62rem] tracking-[0.42em] text-parchment/45">THE GIFTS</p>
            <ul className="mt-4 space-y-6">
              {f.gifts.map((g) => (
                <li key={g.from_id} data-testid="keepsake-gift" data-from={g.from_id} data-to={g.to_id}>
                  <p className="text-[0.66rem] tracking-[0.3em] text-parchment/55">
                    {g.from_name.toUpperCase()} <span className="text-ember-glow/80">→</span> {g.to_name.toUpperCase()}
                  </p>
                  <p data-testid="keepsake-gift-text" className="mt-1.5 font-display text-[1.2rem] italic leading-snug text-parchment/90">
                    “{g.text}”
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="mt-11 font-display text-[1.25rem] italic leading-snug text-ember-glow/90">{f.closing}</p>
        <p className="mt-1.5 text-[0.75rem] tracking-wide text-parchment/45">— {host}</p>

        <footer className="mt-10 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-parchment/10 pt-5">
          <p data-testid="keepsake-names" className="font-display text-[1.05rem] text-parchment/75">
            {f.players.join(' · ')}
          </p>
          <p className="flex items-center gap-2.5">
            <span className="h-1.5 w-1.5 rounded-full bg-ember shadow-[0_0_10px_2px_rgba(232,147,58,0.7)]" />
            <span className="text-[0.62rem] font-medium tracking-[0.42em] text-parchment/75">AFTERGLOW</span>
          </p>
        </footer>
        {room.sources.finale === 'fallback' && (
          <p className="mt-3 text-[0.62rem] tracking-[0.18em] text-parchment/35">WRITTEN BY THE OFFLINE HOST · YOUR WORDS ARE YOUR OWN</p>
        )}
      </div>
    </article>
  )
})

export default KeepsakeCard
