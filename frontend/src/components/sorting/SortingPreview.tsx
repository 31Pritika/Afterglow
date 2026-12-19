import { motion, useReducedMotion, type Variants } from 'framer-motion'
import type { ExperiencePackage } from '../../lib/api'
import OfflineLabel from '../OfflineLabel'
import OpenRoom from '../OpenRoom'
import { EASE } from '../room/ui'

const NUMERALS = ['I', 'II', 'III', 'IV', 'V']

/** The Lantern Sorting, revealed on /create: the lanterns, how the evening runs, then the room. */
export default function SortingPreview({ pkg }: { pkg: ExperiencePackage }) {
  const reduce = useReducedMotion()
  const x = pkg.sorting!
  const [hostName, ...hostRest] = x.host_name.split(/,\s*|\s+[—–-]\s+/)
  const hostFlavour = hostRest.join(', ')

  const opening: Variants = { hidden: {}, show: { transition: { staggerChildren: reduce ? 0.05 : 0.45, delayChildren: 0.3 } } }
  const rise: Variants = {
    hidden: { opacity: 0, y: reduce ? 0 : 18, filter: reduce ? 'none' : 'blur(6px)' },
    show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: reduce ? 0.3 : 1.4, ease: EASE } },
  }
  const inView = {
    initial: { opacity: 0, y: reduce ? 0 : 14 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: '-10%' },
    transition: { duration: 1, ease: EASE },
  }
  const evening = [
    { label: 'FOUR TAPS', title: 'Four questions', line: 'About your year and your people. Tap, don’t type.' },
    { label: 'JUST FOR YOU', title: 'One question of your own', line: 'Written from your answers, for you alone.' },
    { label: 'HOW WELL DO YOU KNOW EACH OTHER?', title: 'Guess their lanterns', line: 'Then see who saw it coming.' },
    { label: 'THE SORTING', title: 'Say it out loud', line: 'One lantern at a time, each with a question for the call.' },
    { label: 'KEEP THE GLOW', title: 'One small promise', line: 'For one person, after tonight.' },
  ]

  return (
    <motion.article data-testid="reveal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }}>
      <motion.header variants={opening} initial="hidden" animate="show" className="flex min-h-[88svh] flex-col justify-center pb-16 pt-10">
        <motion.div variants={rise} className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-[0.68rem] tracking-[0.42em] text-parchment/50">AFTERGLOW PRESENTS</span>
          {pkg.source === 'fallback' && <OfflineLabel />}
        </motion.div>
        <motion.h1 variants={rise} className="mt-7 font-display text-[clamp(3rem,12vw,6.2rem)] font-light leading-[0.98] tracking-[-0.015em] text-parchment">
          {x.title}
        </motion.h1>
        <motion.p variants={rise} className="mt-6 max-w-[34rem] font-display text-[1.35rem] font-light italic leading-snug text-ember-glow/85 sm:text-[1.6rem]">
          {x.tagline}
        </motion.p>
        <motion.div variants={rise} className="mt-10 h-px w-16 bg-ember/70" />
        <motion.p variants={rise} className="mt-8 max-w-[36rem] text-[1rem] leading-relaxed text-parchment/80 sm:text-[1.05rem]">
          {x.premise}
        </motion.p>
      </motion.header>

      <motion.section {...inView} className="border-t border-parchment/10 py-16">
        <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">YOUR HOST TONIGHT</p>
        <p data-testid="host" className="mt-5 font-display text-[2.1rem] font-light leading-tight text-parchment sm:text-[2.6rem]">
          {hostName}
        </p>
        {hostFlavour && <p className="mt-2 font-display text-lg italic text-parchment-dim sm:text-xl">{hostFlavour}</p>}
      </motion.section>

      <motion.section {...inView} className="border-t border-parchment/10 py-16">
        <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">THE FOUR LANTERNS</p>
        <ul className="mt-8 space-y-6">
          {x.types.map((t) => {
            const hex = t.hex
            return (
              <li key={t.name} data-testid="lantern-type" className="grid grid-cols-[1.4rem_1fr] items-baseline gap-x-3">
                <span aria-hidden className="h-2.5 w-2.5 translate-y-[-0.1rem] rounded-full" style={{ background: hex, boxShadow: `0 0 14px 3px ${hex}` }} />
                <span>
                  <span className="block font-display text-[1.5rem] leading-tight" style={{ color: hex }}>
                    {t.name}
                  </span>
                  <span className="mt-1 block text-[0.92rem] leading-relaxed text-parchment-dim">{t.essence}</span>
                </span>
              </li>
            )
          })}
        </ul>
      </motion.section>

      <section className="border-t border-parchment/10 py-16">
        <motion.p {...inView} className="text-[0.68rem] tracking-[0.42em] text-parchment/45">
          THE EVENING
        </motion.p>
        <ol className="relative mt-10">
          <span aria-hidden className="absolute bottom-6 left-[1.05rem] top-3 w-px bg-linear-to-b from-ember/70 via-ember/35 to-ember/10" />
          {evening.map((s, i) => (
            <motion.li key={s.title} data-testid="stage" {...inView} className="relative pb-10 pl-14 last:pb-8">
              <span className="absolute left-0 top-0 flex h-[2.1rem] w-[2.1rem] items-center justify-center rounded-full border border-ember/60 bg-ink font-display text-[0.95rem] italic text-ember-glow">
                {NUMERALS[i]}
              </span>
              <p className="pt-1 text-[0.68rem] tracking-[0.32em] text-parchment/40">{s.label}</p>
              <h3 className="mt-2 font-display text-[1.65rem] leading-tight text-parchment sm:text-[1.9rem]">{s.title}</h3>
              <p className="mt-2 max-w-[34rem] text-[0.92rem] leading-relaxed text-parchment-dim">{s.line}</p>
            </motion.li>
          ))}
          <motion.li {...inView} className="relative pl-14">
            <span className="absolute left-[0.55rem] top-1.5 h-4 w-4 rounded-full bg-ember shadow-[0_0_18px_4px_rgba(232,147,58,0.55)]" />
            <p className="text-[0.68rem] tracking-[0.32em] text-parchment/40">THE FINALE</p>
            <h3 className="mt-2 font-display text-[1.75rem] italic leading-tight text-ember-glow sm:text-[2rem]">{x.keepsake_name}</h3>
            <p className="mt-2 text-[0.92rem] text-parchment-dim">Who you are together, and every promise. Yours to keep.</p>
          </motion.li>
        </ol>
        <motion.p {...inView} data-testid="checks" className="mt-12 text-[0.8rem] tracking-wide text-parchment/50">
          {pkg.checks.map((c) => c.label).join('  ·  ')}
        </motion.p>
      </section>

      <OpenRoom packageId={pkg.id} />
    </motion.article>
  )
}
