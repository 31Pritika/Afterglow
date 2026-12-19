import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Atmosphere from '../components/Atmosphere'
import SortingKeepsake from '../components/sorting/SortingKeepsake'
import { EASE, EMBER_BUTTON } from '../components/room/ui'
import { getKeepsake, type SortFinaleView } from '../lib/api'

/** /k/:code — the keepsake, for someone who couldn't join. */
export default function KeepsakePage() {
  const code = (useParams().code ?? '').toUpperCase()
  const reduce = useReducedMotion()
  const [f, setF] = useState<SortFinaleView | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    getKeepsake(code).then(setF, () => setMissing(true))
  }, [code])

  return (
    <>
      <Atmosphere embers={10} />
      <main className="relative z-10 mx-auto min-h-[100svh] w-full max-w-[42rem] px-6 pb-24 sm:px-8">
        <nav className="pt-6 sm:pt-8">
          <Link to="/" className="flex items-center gap-3" aria-label="AFTERGLOW home">
            <span className="h-1.5 w-1.5 rounded-full bg-ember shadow-[0_0_12px_2px_rgba(232,147,58,0.7)]" />
            <span className="text-[0.72rem] font-medium tracking-[0.42em] text-parchment/85">AFTERGLOW</span>
          </Link>
        </nav>
        {missing && (
          <p className="pt-24 font-display text-[2rem] font-light text-parchment">This keepsake isn’t ready yet.</p>
        )}
        {f && (
          <motion.div
            initial={{ opacity: 0, y: reduce ? 0 : 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduce ? 0.3 : 1.4, ease: EASE }}
            className="pt-12"
          >
            <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">A LANTERN WAS LIT FOR YOU</p>
            <p className="mt-4 font-display text-[1.6rem] font-light leading-snug text-parchment">
              {f.members.map((m) => m.name).join(', ')} wished you were there.
            </p>
            <div className="mt-10">
              <SortingKeepsake f={f} />
            </div>
            <Link to="/" className={`${EMBER_BUTTON} mt-10`}>
              Gather your own people
            </Link>
          </motion.div>
        )}
      </main>
    </>
  )
}
