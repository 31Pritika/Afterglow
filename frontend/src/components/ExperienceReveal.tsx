import { motion, useReducedMotion, type Variants } from 'framer-motion'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createRoom, type ExperiencePackage } from '../lib/api'
import { saveCreds } from '../lib/identity'
import OfflineLabel from './OfflineLabel'

const EASE = [0.22, 1, 0.36, 1] as const
const NUMERALS = ['I', 'II', 'III', 'IV']
const KIND_LABEL = { gather: 'Gather', decoy: 'The decoy', twist: 'The twist', gift: 'The gift' } as const

/** The experience, revealed like the opening of a film. */
export default function ExperienceReveal({ pkg }: { pkg: ExperiencePackage }) {
  const reduce = useReducedMotion()
  const { experience: x } = pkg
  const [name, setName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  const openRoom = async () => {
    if (!name.trim() || pending) return
    setPending(true)
    setError(null)
    try {
      const { code, player_id, token } = await createRoom(pkg.id, name.trim())
      saveCreds(code, { player_id, token })
      navigate(`/r/${code}`)
    } catch (e) {
      setError((e as Error).message)
      setPending(false)
    }
  }

  const [hostName, ...hostRest] = x.host_name.split(/,\s*|\s+[—–-]\s+/)
  const hostFlavour = hostRest.join(', ')

  const opening: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduce ? 0.05 : 0.45, delayChildren: 0.3 } },
  }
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

  return (
    <motion.article data-testid="reveal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }}>
      {/* ——— Opening titles ——— */}
      <motion.header
        variants={opening}
        initial="hidden"
        animate="show"
        className="flex min-h-[88svh] flex-col justify-center pb-16 pt-10"
      >
        <motion.div variants={rise} className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-[0.68rem] tracking-[0.42em] text-parchment/50">AFTERGLOW PRESENTS</span>
          {pkg.source === 'fallback' && <OfflineLabel />}
        </motion.div>
        <motion.h1
          variants={rise}
          className="mt-7 font-display text-[clamp(3rem,12vw,6.2rem)] font-light leading-[0.98] tracking-[-0.015em] text-parchment"
        >
          {x.title}
        </motion.h1>
        <motion.p
          variants={rise}
          className="mt-6 max-w-[34rem] font-display text-[1.35rem] italic font-light leading-snug text-ember-glow/85 sm:text-[1.6rem]"
        >
          {x.tagline}
        </motion.p>
        <motion.div variants={rise} className="mt-10 h-px w-16 bg-ember/70" />
        <motion.p variants={rise} className="mt-8 max-w-[36rem] text-[1rem] leading-relaxed text-parchment/80 sm:text-[1.05rem]">
          {x.premise}
        </motion.p>
      </motion.header>

      {/* ——— The host ——— */}
      <motion.section {...inView} className="border-t border-parchment/10 py-16">
        <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">YOUR HOST TONIGHT</p>
        <p data-testid="host" className="mt-5 font-display text-[2.1rem] font-light leading-tight text-parchment sm:text-[2.6rem]">
          {hostName}
        </p>
        {hostFlavour && (
          <p className="mt-2 font-display text-lg italic text-parchment-dim sm:text-xl">{hostFlavour}</p>
        )}
        <p className="mt-6 max-w-[34rem] text-[0.95rem] leading-relaxed text-parchment-dim">{x.objective}</p>
      </motion.section>

      {/* ——— Roles ——— */}
      <motion.section {...inView} className="border-t border-parchment/10 py-16">
        <p className="text-[0.68rem] tracking-[0.42em] text-parchment/45">THE ROLES</p>
        <ul className="mt-7 space-y-5">
          {x.roles.map((r) => (
            <li key={r.name} className="sm:flex sm:items-baseline sm:gap-6">
              <span className="block font-display text-[1.4rem] leading-tight text-parchment sm:w-[15rem] sm:shrink-0">
                {r.name}
              </span>
              <span className="mt-1 block text-[0.92rem] leading-relaxed text-parchment-dim sm:mt-0">
                {r.description}
              </span>
            </li>
          ))}
        </ul>
      </motion.section>

      {/* ——— The journey ——— */}
      <section className="border-t border-parchment/10 py-16">
        <motion.p {...inView} className="text-[0.68rem] tracking-[0.42em] text-parchment/45">
          THE EVENING · {pkg.minutes_per_stage} MIN EACH
        </motion.p>
        <ol className="relative mt-10">
          <span aria-hidden className="absolute bottom-6 left-[1.05rem] top-3 w-px bg-linear-to-b from-ember/70 via-ember/35 to-ember/10" />
          {x.stages.map((s, i) => (
            <motion.li
              key={s.kind}
              data-testid="stage"
              {...inView}
              transition={{ duration: 1, ease: EASE, delay: reduce ? 0 : 0.1 }}
              className="relative pb-12 pl-14 last:pb-8"
            >
              <span className="absolute left-0 top-0 flex h-[2.1rem] w-[2.1rem] items-center justify-center rounded-full border border-ember/60 bg-ink font-display text-[0.95rem] italic text-ember-glow">
                {NUMERALS[i]}
              </span>
              <p className="pt-1 text-[0.68rem] tracking-[0.32em] text-parchment/40">
                {KIND_LABEL[s.kind].toUpperCase()}
              </p>
              <h3 className="mt-2 font-display text-[1.75rem] leading-tight text-parchment sm:text-[2rem]">{s.title}</h3>
              <p className="mt-3 max-w-[34rem] font-display text-[1.1rem] italic leading-snug text-parchment/70">
                “{s.intro}”
              </p>
              <p className="mt-3 max-w-[34rem] text-[0.92rem] leading-relaxed text-parchment-dim">{s.prompt}</p>
            </motion.li>
          ))}
          <motion.li {...inView} className="relative pl-14">
            <span className="absolute left-[0.55rem] top-1.5 h-4 w-4 rounded-full bg-ember shadow-[0_0_18px_4px_rgba(232,147,58,0.55)]" />
            <p className="text-[0.68rem] tracking-[0.32em] text-parchment/40">THE FINALE</p>
            <h3 className="mt-2 font-display text-[1.75rem] italic leading-tight text-ember-glow sm:text-[2rem]">
              {x.finale_name}
            </h3>
            <p className="mt-2 text-[0.92rem] text-parchment-dim">A keepsake card for everyone to keep.</p>
          </motion.li>
        </ol>
        <motion.p {...inView} data-testid="checks" className="mt-12 text-[0.8rem] tracking-wide text-parchment/50">
          {pkg.checks.map((c) => c.label).join('  ·  ')}
        </motion.p>
      </section>

      {/* ——— Open the room ——— */}
      <motion.section {...inView} className="border-t border-parchment/10 pb-28 pt-16">
        <p className="font-display text-[1.9rem] font-light leading-tight text-parchment sm:text-[2.3rem]">
          Ready when you are.
        </p>
        <form
          className="mt-8 flex flex-col gap-6 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault()
            void openRoom()
          }}
        >
          <label className="block flex-1">
            <span className="text-[0.68rem] tracking-[0.32em] text-parchment/45">YOUR NAME</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={24}
              autoComplete="given-name"
              placeholder="What should everyone call you?"
              className="mt-2 block w-full border-b border-parchment/20 bg-transparent pb-3 font-display text-[1.4rem] text-parchment caret-ember outline-none transition-colors duration-500 placeholder:italic placeholder:text-parchment/25 focus:border-ember"
            />
          </label>
          <button
            type="submit"
            disabled={!name.trim() || pending}
            className="group inline-flex shrink-0 items-center justify-center gap-3 self-start rounded-full border border-ember bg-ember px-7 py-3.5 text-[0.95rem] font-medium text-ink shadow-[0_8px_40px_-8px_rgba(232,147,58,0.6)] transition-all duration-700 ease-glow enabled:hover:bg-ember-glow focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ember-glow disabled:cursor-not-allowed disabled:bg-transparent disabled:text-ember-glow/45 disabled:shadow-none sm:self-auto"
          >
            {pending ? 'Opening…' : 'Open the room'}
            <span aria-hidden className="transition-transform duration-500 ease-glow group-enabled:group-hover:translate-x-1">→</span>
          </button>
        </form>
        {error && (
          <motion.p
            role="alert"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-6 font-display text-lg italic text-ember-glow/80"
          >
            {error}
          </motion.p>
        )}
      </motion.section>
    </motion.article>
  )
}
