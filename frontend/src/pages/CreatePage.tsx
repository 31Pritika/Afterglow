import { motion, useReducedMotion } from 'framer-motion'
import { Link, Navigate, useLocation } from 'react-router-dom'
import Atmosphere from '../components/Atmosphere'

/** Stub: the Context + Generation engines arrive in the next phase. */
export default function CreatePage() {
  const reduce = useReducedMotion()
  const prompt = (useLocation().state as { prompt?: string } | null)?.prompt
  if (!prompt) return <Navigate to="/" replace />

  return (
    <>
      <Atmosphere embers={8} />
      <main className="relative z-10 mx-auto flex min-h-[100svh] max-w-[40rem] flex-col justify-center px-6 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: reduce ? 0 : 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
        >
          <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">YOUR MOMENT</p>
          <blockquote
            data-testid="create-prompt"
            className="mt-6 border-l border-ember/60 pl-5 font-display text-[1.7rem] font-light italic leading-snug text-parchment sm:text-[2.1rem]"
          >
            {prompt}
          </blockquote>
          <p className="mt-10 text-[0.95rem] leading-relaxed text-parchment-dim">
            The writing room is still being built. Soon, AFTERGLOW will turn this into an
            experience for your group right here.
          </p>
          <Link
            to="/"
            className="mt-8 inline-block text-sm text-ember-glow/80 underline decoration-ember/40 underline-offset-4 transition-colors hover:text-ember-glow"
          >
            ← Back
          </Link>
        </motion.div>
      </main>
    </>
  )
}
