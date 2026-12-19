// Shared bits for the room screens, matching ExperienceReveal.
export const EASE = [0.22, 1, 0.36, 1] as const

export const EMBER_BUTTON =
  'group inline-flex shrink-0 items-center justify-center gap-3 rounded-full border border-ember bg-ember px-7 py-3.5 text-[0.95rem] font-medium text-ink shadow-[0_8px_40px_-8px_rgba(232,147,58,0.6)] transition-all duration-700 ease-glow enabled:hover:bg-ember-glow focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ember-glow disabled:cursor-not-allowed disabled:bg-transparent disabled:text-ember-glow/45 disabled:shadow-none'

export const QUIET_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-full border border-parchment/15 px-5 py-3 text-[0.88rem] text-parchment/80 transition-colors duration-300 hover:border-ember/60 hover:text-parchment focus-visible:border-ember focus-visible:outline-none active:bg-ember/10'

export const EYEBROW = 'text-[0.68rem] tracking-[0.42em] text-parchment/45'

/** "Old Lamplighter Ines, keeper of …" → "Old Lamplighter Ines" */
export const hostShortName = (host: string) => host.split(/,\s*|\s+[—–-]\s+/)[0]

/** "2027 prophecy" → "a 2027 prophecy", "ember wish" → "an ember wish" */
export const withArticle = (noun: string) => `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`
