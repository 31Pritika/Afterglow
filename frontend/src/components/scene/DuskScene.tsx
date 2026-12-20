import type { CSSProperties } from 'react'

/*
 * The signature illustration: a winter dusk over a row of small houses in different cities,
 * windows lit, a few lanterns rising from the rooftops. Flat shapes only: the sky is solid
 * bands, never a gradient. Hand-drawn here so every variant shares the same rooftops.
 *
 * Every variant shares the same rooftops.
 * Coordinates: one row of houses is 400 wide, ground at y = 0, roofs going up (negative y).
 */

type Win = [x: number, y: number, w: number, h: number]
type House = { d: string; tone: 0 | 1; windows: Win[]; extra?: string }

const HOUSES: House[] = [
  // a gabled family house
  { d: 'M4 0V-52L31-82L58-52V0Z', tone: 0, windows: [[13, -42, 10, 12], [37, -42, 10, 12], [25, -66, 12, 9]] },
  // a tall flat-roofed city building with a chimney
  {
    d: 'M62 0V-96H110V0Z',
    extra: 'M95-96V-108H103V-96Z',
    tone: 1,
    windows: [[69, -86, 9, 11], [93, -86, 9, 11], [69, -64, 9, 11], [93, -64, 9, 11], [69, -42, 9, 11], [93, -42, 9, 11]],
  },
  // a stepped gable, canal-house style
  {
    d: 'M114 0V-58H120V-66H126V-74H132V-82H152V-74H158V-66H164V-58H170V0Z',
    tone: 0,
    windows: [[124, -46, 10, 13], [150, -46, 10, 13], [137, -72, 10, 10]],
  },
  // a small dome
  { d: 'M174 0V-46H180C180-64 198-68 198-80C198-68 216-64 216-46H222V0Z', tone: 1, windows: [[183, -36, 10, 14], [203, -36, 10, 14]] },
  // a saltbox
  { d: 'M226 0V-40L270-74L290-58V0Z', tone: 0, windows: [[236, -30, 11, 12], [258, -46, 11, 12], [258, -24, 11, 12]] },
  // a low cottage with a chimney
  { d: 'M294 0V-36L315-58L336-36V0Z', extra: 'M323-52V-62H329V-46Z', tone: 1, windows: [[308, -26, 14, 11]] },
  // a little clock tower
  {
    d: 'M340 0V-50H356V-84L366-100L376-84V-50H396V0Z',
    tone: 0,
    windows: [[362, -74, 8, 10], [348, -38, 10, 12], [378, -38, 10, 12]],
  },
]

const WINDOWS = HOUSES.flatMap((h) => h.windows)
// where each house's windows start in WINDOWS
const FIRST = HOUSES.map((_, i) => HOUSES.slice(0, i).reduce((n, h) => n + h.windows.length, 0))
// The order windows switch on in: scattered across the row, not left to right.
const WIN_ORDER = WINDOWS.map((_, i) => (i * 7) % WINDOWS.length)

const GOLD = '#f5c56b'
const CREAM = '#fbf3e8'

/** One row of houses with lit windows. `lit` limits how many windows are on (for the dusk). */
function Row({ tones, lit, flicker, mirror = false, x = 0, y = 0, scale = 1 }: {
  tones: [string, string]
  lit?: number
  flicker?: boolean
  mirror?: boolean
  x?: number
  y?: number
  scale?: number
}) {
  const t = `translate(${x} ${y}) scale(${mirror ? -scale : scale} ${scale})${mirror ? ' translate(-400 0)' : ''}`
  return (
    <g transform={t}>
      <rect x={0} y={-6} width={400} height={8} fill={tones[0]} />
      {HOUSES.map((h, hi) => (
        <g key={hi}>
          <path d={h.d} fill={tones[h.tone]} />
          {h.extra && <path d={h.extra} fill={tones[h.tone]} />}
          {h.windows.map(([wx, wy, ww, wh], wi) => {
            const w = FIRST[hi] + wi
            const order = WIN_ORDER[w]
            const on = lit === undefined || order < lit
            const style = flicker ? ({ ['--d' as string]: `${(order * 0.37) % 2.6}s` } as CSSProperties) : undefined
            return (
              <g
                key={w}
                className={flicker ? 'ds-win' : 'ds-win-static'}
                style={{ ...style, opacity: flicker ? undefined : on ? 1 : 0.12 }}
              >
                <rect x={wx - 3} y={wy - 3} width={ww + 6} height={wh + 6} rx={3} fill={GOLD} opacity={0.28} />
                <rect x={wx} y={wy} width={ww} height={wh} rx={1} fill={GOLD} />
              </g>
            )
          })}
        </g>
      ))}
    </g>
  )
}

/** A small paper lantern: a rounded body with a dark cap and a tiny halo. */
function Lantern({ x, y, s = 1, delay, still, rise }: { x: number; y: number; s?: number; delay?: number; still?: number; rise?: boolean }) {
  const style = rise
    ? ({ ['--d' as string]: `${delay ?? 0}s`, ['--still' as string]: `${still ?? 0}px` } as CSSProperties)
    : undefined
  return (
    <g className={rise ? 'ds-lantern' : undefined} style={style}>
      <g transform={`translate(${x} ${rise ? y : y + (still ?? 0)}) scale(${s})`}>
        <circle r={13} fill={GOLD} opacity={0.22} />
        <path d="M-5.5-8H5.5L7.5 5C7.5 8 5 9 0 9C-5 9-7.5 8-7.5 5Z" fill={GOLD} />
        <path d="M-4.5-8H4.5V-10H-4.5Z" fill="#7a4a3a" />
        <path d="M-2 9H2V11H-2Z" fill="#e8955a" />
      </g>
    </g>
  )
}

function Star({ x, y, r = 2.2 }: { x: number; y: number; r?: number }) {
  // a tiny four-point star, drawn as one path
  return <path d={`M${x} ${y - r * 2}L${x + r * 0.5} ${y - r * 0.5}L${x + r * 2} ${y}L${x + r * 0.5} ${y + r * 0.5}L${x} ${y + r * 2}L${x - r * 0.5} ${y + r * 0.5}L${x - r * 2} ${y}L${x - r * 0.5} ${y - r * 0.5}Z`} fill={CREAM} />
}

/** The landing figure: the full dusk, houses, windows flickering on, lanterns drifting up. */
export function DuskHero({ animate = true }: { animate?: boolean }) {
  const bands: [number, number, string][] = [
    [0, 150, '#4b2a4a'],
    [150, 230, '#7a3f5c'],
    [230, 300, '#b96676'],
    [300, 360, '#d98c8f'],
    [360, 420, '#eca38a'],
    [420, 500, '#f6b98a'],
  ]
  return (
    <svg data-testid="dusk-scene" viewBox="0 0 400 500" preserveAspectRatio="xMidYMax slice" aria-hidden className="absolute inset-0 h-full w-full">
      {bands.map(([y0, y1, c]) => (
        <rect key={y0} x={0} y={y0} width={400} height={y1 - y0 + 1} fill={c} />
      ))}
      <circle cx={318} cy={86} r={17} fill={CREAM} />
      <circle cx={326} cy={80} r={15} fill="#4b2a4a" />
      <Star x={64} y={58} />
      <Star x={168} y={34} r={1.6} />
      <Star x={252} y={112} r={1.4} />
      <circle cx={112} cy={118} r={1.1} fill={CREAM} />
      <circle cx={212} cy={74} r={1} fill={CREAM} />
      <circle cx={368} cy={150} r={1} fill={CREAM} />
      <Row tones={['#3b2340', '#2e1f2b']} flicker={animate} x={0} y={500} scale={1} />
      <Lantern x={31} y={404} rise={animate} delay={0} still={-150} />
      <Lantern x={198} y={406} s={0.85} rise={animate} delay={-5} still={-220} />
      <Lantern x={315} y={428} s={1.1} rise={animate} delay={-9} still={-90} />
      <Lantern x={142} y={402} s={0.7} rise={animate} delay={-12} still={-270} />
    </svg>
  )
}

/**
 * The rooftops along the bottom of the night sky, in deep plum with lit windows and the last
 * band of dusty rose behind them. Used by the room and by the dusk, at the same size, so the
 * dusk hands over to the room without a seam.
 */
export function RoomHorizon({ lit, className = '' }: { lit?: number; className?: string }) {
  const tones: [string, string] = ['#2a1d33', '#231829']
  return (
    <svg
      data-testid="rooftops"
      viewBox="0 0 1600 130"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden
      className={`pointer-events-none absolute inset-x-0 bottom-0 h-[104px] w-full sm:h-[124px] ${className}`}
    >
      <rect x={0} y={26} width={1600} height={26} fill="#2f2445" />
      <rect x={0} y={50} width={1600} height={24} fill="#4b2a4a" />
      <rect x={0} y={72} width={1600} height={58} fill="#d98c8f" />
      {[0, 1, 2, 3].map((i) => (
        <Row key={i} tones={tones} lit={lit === undefined ? undefined : Math.max(0, lit - i * 2)} mirror={i % 2 === 1} x={i * 400} y={130} />
      ))}
    </svg>
  )
}

/** The keepsake inset: a night dusk with rooftops; the constellation is painted over the sky. */
export function CardScene() {
  return (
    <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMax slice" aria-hidden className="absolute inset-0 h-full w-full">
      <rect x={0} y={0} width={400} height={240} fill="#1e1a33" />
      <rect x={0} y={150} width={400} height={30} fill="#2f2445" />
      <rect x={0} y={178} width={400} height={26} fill="#4b2a4a" />
      <rect x={0} y={202} width={400} height={38} fill="#d98c8f" />
      <Row tones={['#2a1d33', '#231829']} x={0} y={240} scale={0.75} />
      <Row tones={['#2a1d33', '#231829']} x={300} y={240} scale={0.75} mirror />
    </svg>
  )
}

/** A tiny lantern mark, for the wordmark and captions. */
export function LanternMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="-8 -11 16 23" aria-hidden className={`inline-block h-[14px] w-[10px] shrink-0 ${className}`}>
      <path d="M-5.5-8H5.5L7.5 5C7.5 8 5 9 0 9C-5 9-7.5 8-7.5 5Z" fill={GOLD} />
      <path d="M-4.5-8H4.5V-10H-4.5Z" fill="#4b2a4a" />
      <path d="M-2 9H2V11H-2Z" fill="#4b2a4a" />
    </svg>
  )
}

/** A small hand-drawn star. */
export function StarMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="-5 -5 10 10" aria-hidden className={`inline-block h-[10px] w-[10px] shrink-0 ${className}`}>
      <path d="M0-4.4L1-1L4.4 0L1 1L0 4.4L-1 1L-4.4 0L-1-1Z" fill="currentColor" />
    </svg>
  )
}

/** A wavy hairline divider. */
export function WavyRule({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 8" preserveAspectRatio="none" aria-hidden className={`block h-2 w-full ${className}`}>
      <path
        d="M0 4C10 0 20 0 30 4S50 8 60 4S80 0 90 4S110 8 120 4S140 0 150 4S170 8 180 4S200 0 210 4S230 8 240 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
