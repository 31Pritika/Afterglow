import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import type { ExperiencePackage } from '../../lib/api'
import { GRID } from '../day/Wordmark'
import OfflineLabel from '../OfflineLabel'
import OpenRoom from '../OpenRoom'
import { EASE } from '../room/ui'

/** The Lantern Sorting, revealed on /create: the host, the lanterns, how the evening runs, then the room. */
export default function SortingPreview({ pkg }: { pkg: ExperiencePackage }) {
  const reduce = useReducedMotion()
  const x = pkg.sorting!
  const [hostName, ...hostRest] = x.host_name.split(/,\s*|\s+[—–-]\s+/)
  const hostFlavour = hostRest.join(', ')

  const rise = (i: number) => ({
    initial: { opacity: 0, y: reduce ? 0 : 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.3, ease: EASE, delay: reduce ? 0 : 0.1 + i * 0.08 },
  })
  const evening = [
    { title: 'Four questions', line: 'About your year and your people. Tap, don’t type.' },
    { title: 'One question of your own', line: 'Written from your answers, for you alone.' },
    { title: 'Guess their lanterns', line: 'How well do you know each other? Then see who saw it coming.' },
    { title: 'Say it out loud', line: 'One lantern at a time, each with a question for the call.' },
    { title: 'One small promise', line: 'For one person, after tonight.' },
  ]

  return (
    <motion.article data-testid="reveal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
      <header className="flex min-h-[78svh] flex-col justify-end pb-14 pt-12">
        <motion.div {...rise(0)} className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="text-[0.88rem] text-fg-2">Written for your evening</span>
          {pkg.source === 'fallback' && <OfflineLabel />}
        </motion.div>
        <motion.h1 {...rise(1)} className="headline mt-5 max-w-[14ch] text-[clamp(3.2rem,12vw,8.5rem)]">
          {x.title}
        </motion.h1>
        <div className={`${GRID} mt-10 gap-y-6`}>
          <motion.p {...rise(2)} className="col-span-4 text-[1.35rem] font-medium leading-[1.2] tracking-[-0.02em] md:col-span-5">
            {x.tagline}
          </motion.p>
          <motion.p {...rise(3)} className="col-span-4 max-w-[34rem] text-[1rem] leading-[1.6] text-fg-2 md:col-span-6 md:col-start-7">
            {x.premise}
          </motion.p>
        </div>
      </header>

      <Row label="Your host">
        <p data-testid="host" className="text-[clamp(1.8rem,4vw,2.6rem)] font-medium leading-[1.05] tracking-[-0.035em]">
          {hostName}
        </p>
        {hostFlavour && <p className="mt-2 text-[1rem] text-fg-2">{hostFlavour}</p>}
      </Row>

      <Row label="The four lanterns">
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {x.types.map((t) => (
            <li key={t.name} data-testid="lantern-type" className="flex gap-4 border-t border-line py-4">
              <span aria-hidden className="mt-1.5 h-3 w-3 shrink-0 rounded-[1px]" style={{ background: t.hex }} />
              <span>
                <span className="block text-[1.25rem] font-medium leading-tight tracking-[-0.02em]">{t.name}</span>
                <span className="mt-1 block text-[0.95rem] leading-[1.5] text-fg-2">{t.essence}</span>
              </span>
            </li>
          ))}
        </ul>
      </Row>

      <Row label="The evening">
        <ol>
          {evening.map((s, i) => (
            <li key={s.title} data-testid="stage" className="grid grid-cols-[3rem_1fr] border-t border-line py-4 sm:grid-cols-[4rem_1fr_1.4fr] sm:gap-x-6">
              <span className="text-[0.9rem] text-accent [font-variant-numeric:tabular-nums]">{String(i + 1).padStart(2, '0')}</span>
              <span className="text-[1.2rem] font-medium leading-tight tracking-[-0.02em]">{s.title}</span>
              <span className="col-start-2 mt-1 text-[0.95rem] leading-[1.5] text-fg-2 sm:col-start-3 sm:mt-0">{s.line}</span>
            </li>
          ))}
          <li className="grid grid-cols-[3rem_1fr] border-y border-line py-4 sm:grid-cols-[4rem_1fr_1.4fr] sm:gap-x-6">
            <span className="text-[0.9rem] text-fg-2">End</span>
            <span className="text-[1.2rem] font-medium leading-tight tracking-[-0.02em]">{x.keepsake_name}</span>
            <span className="col-start-2 mt-1 text-[0.95rem] leading-[1.5] text-fg-2 sm:col-start-3 sm:mt-0">
              Who you are together, and every promise. Yours to keep.
            </span>
          </li>
        </ol>
        <p data-testid="checks" className="mt-5 text-[0.85rem] text-fg-2">
          {pkg.checks.map((c) => c.label).join('  ·  ')}
        </p>
      </Row>

      <OpenRoom packageId={pkg.id} />
    </motion.article>
  )
}

/** A section: a small label in the left columns, content in the rest, a hairline above. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <motion.section
      initial={{ opacity: 0, y: reduce ? 0 : 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-10%' }}
      transition={{ duration: 0.3, ease: EASE }}
      className={`${GRID} gap-y-5 border-t border-line py-10 sm:py-14`}
    >
      <h2 className="col-span-4 text-[0.88rem] text-fg-2 md:col-span-3">{label}</h2>
      <div className="col-span-4 md:col-span-9">{children}</div>
    </motion.section>
  )
}
