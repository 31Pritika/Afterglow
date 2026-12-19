import { forwardRef, useEffect, useRef } from 'react'
import { hexRgb, type SortFinaleView } from '../../lib/api'
import { paintKeepsakeSky } from '../../sky/keepsake'
import type { Rgb } from '../../sky/model'
import { hostShortName } from '../room/ui'
import { promiseText } from './lib'
import { TypeDot } from './parts'

const dateOf = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/**
 * The Lantern Sorting keepsake: who the group is together, every lantern and every promise.
 * This node is what "Save keepsake" turns into a PNG, and what /k/:code shows.
 */
const SortingKeepsake = forwardRef<HTMLElement, { f: SortFinaleView; offline?: boolean }>(function SortingKeepsake({ f, offline }, ref) {
  const skyRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = skyRef.current
    if (!canvas) return
    const lanterns = f.members.map((m) => ({ id: m.player_id, name: m.name, rgb: hexRgb(f.types[m.type_index].hex) as Rgb }))
    const threads = f.promises.map((p) => ({ from: p.from_id, to: p.to_id }))
    const paint = () => paintKeepsakeSky(canvas, lanterns, threads)
    paint()
    document.fonts?.ready.then(paint)
    const ro = new ResizeObserver(paint)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [f])

  return (
    <article
      ref={ref}
      data-testid="keepsake"
      className="relative overflow-hidden border border-ember/25 bg-[#120c09] px-7 pb-10 pt-8 text-parchment sm:px-12 sm:pb-12"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3"
        style={{ background: 'radial-gradient(ellipse at 50% 110%, rgba(232,147,58,0.16), rgba(138,63,23,0.06) 45%, transparent 70%)' }}
      />
      <div aria-hidden className="pointer-events-none absolute inset-2 border border-ember/10" />

      <div className="relative">
        <header className="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <p className="text-[0.62rem] tracking-[0.42em] text-ember-glow/80">{f.keepsake_name.toUpperCase()}</p>
          <p data-testid="keepsake-date" className="shrink-0 text-[0.62rem] tracking-[0.3em] text-parchment/45">
            {dateOf(f.created_at).toUpperCase()}
          </p>
        </header>

        <canvas ref={skyRef} aria-hidden className="mt-4 block h-44 w-full sm:h-52" />

        <h2 data-testid="keepsake-identity" className="mt-4 font-display text-[clamp(2.1rem,8.5vw,3.1rem)] font-light leading-[1.04]">
          {f.identity_name}
        </h2>
        <div className="mt-5 h-px w-16 bg-ember/70" />
        <div data-testid="keepsake-lines" className="mt-5 space-y-1.5">
          {f.identity_lines.map((l, i) => (
            <p key={i} className="font-display text-[1.2rem] leading-[1.4] text-parchment/90 sm:text-[1.3rem]">
              {l}
            </p>
          ))}
        </div>

        <section className="mt-10">
          <p className="text-[0.62rem] tracking-[0.42em] text-parchment/45">THE LANTERNS</p>
          <ul className="mt-4 divide-y divide-parchment/8 border-y border-parchment/8">
            {f.members.map((m) => {
              const t = f.types[m.type_index]
              return (
                <li key={m.player_id} data-testid="keepsake-member" data-player={m.player_id} data-type-index={m.type_index} className="flex items-baseline justify-between gap-4 py-2.5">
                  <span className="font-display text-[1.2rem] text-parchment">{m.name}</span>
                  <span className="flex items-center gap-2 text-[0.85rem]" style={{ color: t.hex }}>
                    <TypeDot type={t} size={6} />
                    {t.name}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>

        {f.promises.length > 0 && (
          <section className="mt-10">
            <p className="text-[0.62rem] tracking-[0.42em] text-parchment/45">THE PROMISES</p>
            <ul className="mt-4 space-y-2.5">
              {f.promises.map((p) => (
                <li key={p.from_id} data-testid="keepsake-promise" data-from={p.from_id} data-to={p.to_id} className="font-display text-[1.18rem] leading-snug text-parchment/90">
                  <span className="text-parchment">{p.from_name} <span className="text-ember-glow/85">→</span> {p.to_name}:</span>{' '}
                  <span className="italic text-ember-glow/90">{promiseText(p.text)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="mt-11 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-parchment/10 pt-5">
          <p className="text-[0.75rem] tracking-wide text-parchment/45">Sorted by {hostShortName(f.host_name)}</p>
          <p className="flex items-center gap-2.5">
            <span className="h-1.5 w-1.5 rounded-full bg-ember shadow-[0_0_10px_2px_rgba(232,147,58,0.7)]" />
            <span className="text-[0.62rem] font-medium tracking-[0.42em] text-parchment/75">AFTERGLOW</span>
          </p>
        </footer>
        {offline && (
          <p className="mt-3 text-[0.62rem] tracking-[0.18em] text-parchment/35">WRITTEN BY THE OFFLINE HOST · YOUR CHOICES ARE YOUR OWN</p>
        )}
      </div>
    </article>
  )
})

export default SortingKeepsake
