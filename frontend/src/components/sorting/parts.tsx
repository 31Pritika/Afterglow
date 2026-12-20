import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import type { TypeView } from '../../lib/api'
import { EASE } from '../room/ui'

/** The host's one short line for this screen: quiet, signed with the host's name. */
export function HostLine({ host, children, delay = 0.2 }: { host: string; children: ReactNode; delay?: number }) {
  const reduce = useReducedMotion()
  return (
    <motion.p
      data-testid="host-line"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3, ease: EASE, delay: reduce ? 0 : delay }}
      className="text-[1rem] leading-snug text-fg-2"
    >
      {children} <span className="whitespace-nowrap text-[0.82rem] text-fg/35">· {host}</span>
    </motion.p>
  )
}

/** The small line above a screen, e.g. "Question 2 of 4", with optional step marks. */
export function Eyebrow({ children, steps, at }: { children: ReactNode; steps?: number; at?: number }) {
  return (
    <div className="flex items-center gap-4">
      <p className="text-[0.85rem] text-fg-2 [font-variant-numeric:tabular-nums]">{children}</p>
      {steps !== undefined && (
        <span aria-hidden className="flex gap-1">
          {Array.from({ length: steps }, (_, i) => (
            <span
              key={i}
              className={`h-px w-4 transition-colors duration-300 ${i < (at ?? 0) ? 'bg-fg' : i === at ? 'bg-fg/45' : 'bg-line'}`}
            />
          ))}
        </span>
      )}
    </div>
  )
}

/** The question itself: large and tight, the one thing to read on the screen. */
export function Ask({ children, testId = 'question' }: { children: ReactNode; testId?: string }) {
  return (
    <h1 data-testid={testId} className="mt-5 text-[clamp(2.1rem,8.4vw,3.3rem)] font-medium leading-[1.04] tracking-[-0.035em] text-fg">
      {children}
    </h1>
  )
}

/** One big tap target: a hairline rectangle. The chosen one inverts. */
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
  /** A type colour, for choices that are lanterns: a thin bar on the left edge. */
  accent?: string
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={chosen}
      disabled={disabled}
      onClick={onClick}
      style={accent ? { boxShadow: `inset 3px 0 0 ${accent}` } : undefined}
      className={`relative flex min-h-[4rem] w-full items-center gap-4 rounded-[3px] border px-5 py-4 text-left text-[1.12rem] leading-snug tracking-[-0.01em] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default ${
        chosen
          ? 'border-fg bg-fg text-bg'
          : dim
            ? 'border-line text-fg/35'
            : 'border-line text-fg enabled:hover:border-fg/60 enabled:active:bg-fg/5'
      } ${className}`}
    >
      {children}
    </button>
  )
}

export function TypeDot({ type, size = 8 }: { type: TypeView; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: type.hex }} />
}

export function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="mt-4 text-[1rem] text-accent">
      {error}
    </p>
  )
}
