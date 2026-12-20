import { motion, useReducedMotion, type Variants } from 'framer-motion'
import type { ExperiencePackage } from '../lib/api'
import OfflineLabel from './OfflineLabel'
import OpenRoom from './OpenRoom'

const EASE = [0.22, 1, 0.36, 1] as const
const NUMERALS = ['I', 'II', 'III', 'IV']
const KIND_LABEL = { gather: 'Gather', decoy: 'The decoy', twist: 'The twist', gift: 'The gift' } as const

/** The experience, revealed like the opening of a film. */
export default function ExperienceReveal({ pkg }: { pkg: ExperiencePackage }) {
  const reduce = useReducedMotion()
  const x = pkg.experience!
  const [hostName, ...hostRest] = x.host_name.split(/,\s*|\s+[—–-]\s+/)
  const hostFlavour = hostRest.join(', ')

  const opening: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduce ? 0.05 : 0.45, delayChildren: 0.3 } },
  }
  const rise: Variants = {
    hidden: { opacity: 0, y: reduce ? 0 : 18, filter: reduce ? 'none' : 'none' },
    show: { opacity: 1, y: 0, filter: 'none', transition: { duration: reduce ? 0.3 : 0.3, ease: EASE } },
  }
  const inView = {
    initial: { opacity: 0, y: reduce ? 0 : 14 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: '-10%' },
    transition: { duration: 0.3, ease: EASE },
  }

  return (
    <motion.article data-testid="reveal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
      {/* ——— Opening titles ——— */}
      <motion.header
        variants={opening}
        initial="hidden"
        animate="show"
        className="flex min-h-[88svh] flex-col justify-center pb-16 pt-10"
      >
        <motion.div variants={rise} className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-[0.82rem] text-fg-2">Afterglow presents</span>
          {pkg.source === 'fallback' && <OfflineLabel />}
        </motion.div>
        <motion.h1
          variants={rise}
          className="mt-7 text-[clamp(3rem,12vw,6.2rem)] leading-[0.98] tracking-[-0.015em] text-fg"
        >
          {x.title}
        </motion.h1>
        <motion.p
          variants={rise}
          className="mt-6 max-w-[34rem] text-[1.35rem] leading-snug text-accent/85 sm:text-[1.6rem]"
        >
          {x.tagline}
        </motion.p>
        <motion.div variants={rise} className="mt-10 h-px w-16 bg-accent/70" />
        <motion.p variants={rise} className="mt-8 max-w-[36rem] text-[1rem] leading-relaxed text-fg/80 sm:text-[1.05rem]">
          {x.premise}
        </motion.p>
      </motion.header>

      {/* ——— The host ——— */}
      <motion.section {...inView} className="border-t border-line py-16">
        <p className="text-[0.82rem] text-fg-2">Your host tonight</p>
        <p data-testid="host" className="mt-5 text-[2.1rem] leading-tight text-fg sm:text-[2.6rem]">
          {hostName}
        </p>
        {hostFlavour && (
          <p className="mt-2 text-lg text-fg-2 sm:text-xl">{hostFlavour}</p>
        )}
        <p className="mt-6 max-w-[34rem] text-[0.95rem] leading-relaxed text-fg-2">{x.objective}</p>
      </motion.section>

      {/* ——— Roles ——— */}
      <motion.section {...inView} className="border-t border-line py-16">
        <p className="text-[0.82rem] text-fg-2">The roles</p>
        <ul className="mt-7 space-y-5">
          {x.roles.map((r) => (
            <li key={r.name} className="sm:flex sm:items-baseline sm:gap-6">
              <span className="block text-[1.4rem] leading-tight text-fg sm:w-[15rem] sm:shrink-0">
                {r.name}
              </span>
              <span className="mt-1 block text-[0.92rem] leading-relaxed text-fg-2 sm:mt-0">
                {r.description}
              </span>
            </li>
          ))}
        </ul>
      </motion.section>

      {/* ——— The journey ——— */}
      <section className="border-t border-line py-16">
        <motion.p {...inView} className="text-[0.82rem] text-fg-2">
          THE EVENING · {pkg.minutes_per_stage} MIN EACH
        </motion.p>
        <ol className="relative mt-10">
          <span aria-hidden className="absolute bottom-6 left-[1.05rem] top-3 w-px bg-line" />
          {x.stages.map((s, i) => (
            <motion.li
              key={s.kind}
              data-testid="stage"
              {...inView}
              transition={{ duration: 0.3, ease: EASE, delay: reduce ? 0 : 0.1 }}
              className="relative pb-12 pl-14 last:pb-8"
            >
              <span className="absolute left-0 top-0 flex h-[2.1rem] w-[2.1rem] items-center justify-center rounded-full border border-accent/60 bg-bg text-[0.95rem] text-accent">
                {NUMERALS[i]}
              </span>
              <p className="pt-1 text-[0.82rem] text-fg-2">
                {KIND_LABEL[s.kind]}
              </p>
              <h3 className="mt-2 text-[1.75rem] leading-tight text-fg sm:text-[2rem]">{s.title}</h3>
              <p className="mt-3 max-w-[34rem] text-[1.1rem] leading-snug text-fg/70">
                “{s.intro}”
              </p>
              <p className="mt-3 max-w-[34rem] text-[0.92rem] leading-relaxed text-fg-2">{s.prompt}</p>
            </motion.li>
          ))}
          <motion.li {...inView} className="relative pl-14">
            <span className="absolute left-[0.55rem] top-1.5 h-4 w-4 rounded-full bg-accent" />
            <p className="text-[0.82rem] text-fg-2">The finale</p>
            <h3 className="mt-2 text-[1.75rem] leading-tight text-accent sm:text-[2rem]">
              {x.finale_name}
            </h3>
            <p className="mt-2 text-[0.92rem] text-fg-2">A keepsake card for everyone to keep.</p>
          </motion.li>
        </ol>
        <motion.p {...inView} data-testid="checks" className="mt-12 text-[0.8rem] text-fg/50">
          {pkg.checks.map((c) => c.label).join('  ·  ')}
        </motion.p>
      </section>

      <OpenRoom packageId={pkg.id} />
    </motion.article>
  )
}
