import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import type { TypeView } from '../../lib/api'
import { EASE } from '../room/ui'

/** The host's one short line for this screen. */
export function HostLine({ host, children, delay = 0.2 }: { host: string; children: ReactNode; delay?: number }) {
  const reduce = useReducedMotion()
  return (
    <motion.p
      data-testid="host-line"
      initial={{ opacity: 0, y: reduce ? 0 : 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0.2 : 1, ease: EASE, delay: reduce ? 0 : delay }}
      className="font-display text-[1.08rem] italic leading-snug text-parchment/65"
    >
      {children} <span className="font-sans text-[0.72rem] not-italic tracking-wide text-parchment/40">— {host}</span>
    </motion.p>
  )
}

/** Small caps line above a screen, e.g. QUESTION 2 OF 4, with optional step dots. */
export function Eyebrow({ children, steps, at }: { children: ReactNode; steps?: number; at?: number }) {
  return (
    <div className="flex items-center gap-4">
      <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">{children}</p>
      {steps !== undefined && (
        <span aria-hidden className="flex gap-1.5">
          {Array.from({ length: steps }, (_, i) => (
            <span
              key={i}
              className={`h-1 w-1 rounded-full transition-colors duration-700 ${
                i < (at ?? 0) ? 'bg-ember shadow-[0_0_6px_1px_rgba(232,147,58,0.6)]' : i === at ? 'bg-ember-glow/70' : 'bg-parchment/15'
              }`}
            />
          ))}
        </span>
      )}
    </div>
  )
}

/** The question itself: large, warm, the one thing to read on the screen. */
export function Ask({ children, testId = 'question' }: { children: ReactNode; testId?: string }) {
  return (
    <h1 data-testid={testId} className="mt-6 font-display text-[clamp(2rem,8.6vw,3rem)] font-light leading-[1.08] text-parchment">
      {children}
    </h1>
  )
}

/** One big tap target. The chosen one gets the ember line and glow. */
export function Choice({
  children,
  chosen,
  dim,
  onClick,
  disabled,
  testId = 'choice',
  className = '',
  accent,
}: {
  children: ReactNode
  chosen: boolean
  dim?: boolean
  onClick: () => void
  disabled?: boolean
  testId?: string
  className?: string
  /** A type colour, for choices that are lanterns. */
  accent?: string
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={chosen}
      disabled={disabled}
      onClick={onClick}
      style={accent && chosen ? { borderColor: accent, boxShadow: `0 0 28px -10px ${accent}` } : undefined}
      className={`relative flex min-h-[4.25rem] w-full items-center gap-4 rounded-[1.1rem] border px-5 py-4 text-left font-display text-[1.32rem] leading-snug transition-all duration-500 ease-glow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ember/70 active:scale-[0.99] disabled:cursor-default ${
        chosen
          ? 'border-ember/80 bg-ember/[0.09] text-ember-glow shadow-[0_0_32px_-12px_rgba(232,147,58,0.7)]'
          : dim
            ? 'border-parchment/8 text-parchment/40'
            : 'border-parchment/14 text-parchment enabled:hover:border-ember/50 enabled:hover:bg-ember/[0.04]'
      } ${className}`}
    >
      {children}
    </button>
  )
}

export function TypeDot({ type, size = 8 }: { type: TypeView; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, background: type.hex, boxShadow: `0 0 ${size + 4}px ${size / 3}px ${type.hex}88` }}
    />
  )
}

export function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="mt-4 font-display text-lg italic text-ember-glow/85">
      {error}
    </p>
  )
}
