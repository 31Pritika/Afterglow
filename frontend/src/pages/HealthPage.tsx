import { motion } from 'framer-motion'
import { useEffect, useState } from 'react'

type Health =
  | { state: 'loading' }
  | { state: 'ok'; service: string }
  | { state: 'error'; message: string }

export default function HealthPage() {
  const [health, setHealth] = useState<Health>({ state: 'loading' })

  useEffect(() => {
    fetch('/api/health')
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = (await res.json()) as { status: string; service: string }
        setHealth({ state: 'ok', service: data.service })
      })
      .catch((err: Error) => setHealth({ state: 'error', message: err.message }))
  }, [])

  return (
    <main className="flex min-h-full flex-col items-center justify-center px-6 text-center">
      <motion.h1
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1.2, ease: 'easeOut' }}
        className="font-display text-5xl tracking-[0.2em] sm:text-7xl"
      >
        AFTERGLOW
      </motion.h1>
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.6, duration: 1 }}
        className="mt-4 font-display text-lg italic text-parchment/60"
      >
        one night, every city
      </motion.p>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.2, duration: 0.8 }}
        className="mt-16 flex items-center gap-3 text-sm"
        data-testid="health"
        data-state={health.state}
      >
        <span
          className={
            'h-2 w-2 rounded-full ' +
            (health.state === 'ok'
              ? 'bg-ember shadow-[0_0_12px_var(--color-ember)]'
              : health.state === 'error'
                ? 'bg-red-400'
                : 'animate-pulse bg-parchment/40')
          }
        />
        <span className="text-parchment/70">
          {health.state === 'loading' && 'Reaching the backend…'}
          {health.state === 'ok' && `Backend is lit · ${health.service}`}
          {health.state === 'error' && `Backend unreachable (${health.message})`}
        </span>
      </motion.div>
    </main>
  )
}
