import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Wordmark, { FRAME, GRID } from '../components/day/Wordmark'
import SortingKeepsake from '../components/sorting/SortingKeepsake'
import { EASE, EMBER_BUTTON } from '../components/room/ui'
import { getKeepsake, type SortFinaleView } from '../lib/api'
import { useTheme } from '../lib/theme'

/** /k/:code — the keepsake, in daylight, for someone who couldn't join. */
export default function KeepsakePage() {
  useTheme('day')
  const code = (useParams().code ?? '').toUpperCase()
  const reduce = useReducedMotion()
  const [f, setF] = useState<SortFinaleView | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    getKeepsake(code).then(setF, () => setMissing(true))
  }, [code])

  return (
    <div className="min-h-[100svh] bg-bg text-fg">
      <header className={`${FRAME} flex items-center justify-between py-5 sm:py-7`}>
        <Wordmark />
      </header>
      <main className={`${FRAME} border-t border-line pb-24`}>
        {missing && <p className="headline pt-24 text-[clamp(2.4rem,8vw,4rem)]">This keepsake isn’t ready yet.</p>}
        {f && (
          <motion.div
            initial={{ opacity: 0, y: reduce ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: EASE }}
            className={`${GRID} gap-y-10 pt-10 sm:pt-14`}
          >
            <div className="col-span-4 md:col-span-5">
              <p className="text-[0.88rem] text-fg-2">A lantern was lit for you</p>
              <p className="mt-4 text-[clamp(1.9rem,4.4vw,3rem)] font-medium leading-[1.05] tracking-[-0.035em]">
                {f.members.map((m) => m.name).join(', ')} wished you were there.
              </p>
              <p className="mt-5 max-w-[26rem] text-[1rem] leading-[1.6] text-fg-2">
                They spent the evening on a call, apart, playing Afterglow. This is what they made.
              </p>
              <Link to="/" className={`${EMBER_BUTTON} mt-8`}>
                Gather your own people
              </Link>
            </div>
            <div className="col-span-4 md:col-span-7 lg:col-span-6 lg:col-start-7">
              <div className="border border-line">
                <SortingKeepsake f={f} />
              </div>
            </div>
          </motion.div>
        )}
      </main>
    </div>
  )
}
