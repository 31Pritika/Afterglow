import { forwardRef, useEffect, useRef } from 'react'
import { hexRgb, type SortFinaleView } from '../../lib/api'
import { paintKeepsakeSky } from '../../sky/keepsake'
import type { Rgb } from '../../sky/model'
import { hostShortName } from '../room/ui'
import { promiseText } from './lib'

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

  // Fixed paper-and-ink colours: the card is printed matter, the same on a day page or in the night room.
  return (
    <article
      ref={ref}
      data-testid="keepsake"
      className="relative bg-paper px-6 pb-7 pt-6 text-ink sm:px-10 sm:pb-9 sm:pt-8"
    >
      <header className="flex items-baseline justify-between gap-4 border-b border-ink/15 pb-3 text-[0.8rem]">
        <p className="font-medium">{f.keepsake_name}</p>
        <p data-testid="keepsake-date" className="shrink-0 text-[#6b665c] [font-variant-numeric:tabular-nums]">
          {dateOf(f.created_at)}
        </p>
      </header>

      <div className="mt-5 overflow-hidden rounded-[2px] bg-night">
        <canvas ref={skyRef} aria-hidden className="block h-44 w-full sm:h-56" />
      </div>

      <h2 data-testid="keepsake-identity" className="mt-7 font-serif text-[clamp(2.2rem,8.4vw,3.4rem)] leading-[1.02] tracking-[-0.02em]">
        {f.identity_name}
      </h2>
      <div data-testid="keepsake-lines" className="mt-4 max-w-[34rem] space-y-1.5">
        {f.identity_lines.map((l, i) => (
          <p key={i} className="text-[1.02rem] leading-[1.5] text-ink/80">
            {l}
          </p>
        ))}
      </div>

      <section className="mt-9">
        <p className="text-[0.8rem] text-[#6b665c]">The lanterns</p>
        <ul className="mt-2 divide-y divide-ink/12 border-y border-ink/12">
          {f.members.map((m) => {
            const t = f.types[m.type_index]
            return (
              <li key={m.player_id} data-testid="keepsake-member" data-player={m.player_id} data-type-index={m.type_index} className="flex items-baseline justify-between gap-4 py-2.5">
                <span className="text-[1.05rem] font-medium tracking-[-0.01em]">{m.name}</span>
                <span className="flex items-center gap-2 text-[0.9rem] text-ink/75">
                  <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[1px]" style={{ background: t.hex }} />
                  {t.name}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      {f.promises.length > 0 && (
        <section className="mt-9">
          <p className="text-[0.8rem] text-[#6b665c]">The promises</p>
          <ul className="mt-2 divide-y divide-ink/12 border-y border-ink/12">
            {f.promises.map((p) => (
              <li key={p.from_id} data-testid="keepsake-promise" data-from={p.from_id} data-to={p.to_id} className="py-2.5 text-[1rem] leading-snug">
                <span className="text-ink/60">{p.from_name} → {p.to_name}:</span> <span>{promiseText(p.text)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[0.8rem]">
        <p className="text-[#6b665c]">Sorted by {hostShortName(f.host_name)}</p>
        <p className="flex items-center gap-1.5 font-semibold tracking-[-0.02em]">
          <span aria-hidden className="h-[6px] w-[6px] rounded-full bg-rust" />
          Afterglow
        </p>
      </footer>
      {offline && <p className="mt-2 text-[0.75rem] text-[#6b665c]">Written by the offline host. Your choices are your own.</p>}
    </article>
  )
})

export default SortingKeepsake
