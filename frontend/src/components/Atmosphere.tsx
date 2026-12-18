import { useMemo, type CSSProperties } from 'react'

// Fine film grain as an inline SVG noise texture.
const GRAIN = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`

// Deterministic pseudo-random so embers don't jump between renders.
function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

type Props = { embers?: number }

/** Fixed background: afterglow horizon, film grain and a few drifting embers. */
export default function Atmosphere({ embers = 14 }: Props) {
  const particles = useMemo(() => {
    const rand = seeded(2027)
    return Array.from({ length: embers }, (_, i) => ({
      id: i,
      left: `${rand() * 100}%`,
      bottom: `${-5 + rand() * 30}%`,
      size: 1.5 + rand() * 2.5,
      duration: 18 + rand() * 22,
      delay: -rand() * 40,
      sway: (rand() - 0.5) * 60,
      opacity: 0.35 + rand() * 0.5,
    }))
  }, [embers])

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-ink">
      {/* Sky just after sunset: cool ink above, warm glow pooled on the horizon */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to bottom, #0b0908 0%, #0f0b09 45%, #1a0f0a 78%, #26130b 100%)',
        }}
      />
      <div
        className="absolute left-1/2 h-[70vh] w-[180vw] -translate-x-1/2 sm:w-[140vw]"
        style={{
          bottom: '-38vh',
          background:
            'radial-gradient(ellipse at center, rgba(232,147,58,0.34) 0%, rgba(176,82,32,0.22) 28%, rgba(110,42,18,0.10) 52%, transparent 72%)',
          filter: 'blur(8px)',
        }}
      />
      {/* thin bright horizon line */}
      <div
        className="absolute left-1/2 h-px w-[120vw] -translate-x-1/2 opacity-40"
        style={{
          bottom: '0',
          background:
            'linear-gradient(to right, transparent, rgba(246,194,127,0.6) 50%, transparent)',
        }}
      />

      {particles.map((p) => (
        <span
          key={p.id}
          className="animate-drift absolute rounded-full bg-ember-glow"
          style={
            {
              left: p.left,
              bottom: p.bottom,
              width: p.size,
              height: p.size,
              boxShadow: `0 0 ${p.size * 4}px rgba(232,147,58,0.8)`,
              animationDelay: `${p.delay}s`,
              '--drift-duration': `${p.duration}s`,
              '--drift-sway': `${p.sway}px`,
              '--ember-opacity': p.opacity,
            } as CSSProperties
          }
        />
      ))}

      {/* film grain */}
      <div
        className="absolute inset-0 opacity-[0.07] mix-blend-overlay"
        style={{ backgroundImage: GRAIN, backgroundSize: '160px 160px' }}
      />
      {/* vignette */}
      <div
        className="absolute inset-0"
        style={{ background: 'radial-gradient(ellipse at 50% 40%, transparent 55%, rgba(0,0,0,0.55) 100%)' }}
      />
    </div>
  )
}
