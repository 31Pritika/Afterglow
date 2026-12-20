// Shared bits for every screen, day and night: they follow the semantic colours.
export const EASE = [0.22, 1, 0.36, 1] as const

/** The primary action: plum on a day page, window gold at night. */
export const EMBER_BUTTON =
  'group inline-flex shrink-0 items-center justify-center gap-3 rounded-xl border border-btn bg-btn px-6 py-3.5 text-[0.95rem] font-medium text-btn-fg transition-colors duration-200 enabled:hover:bg-btn/88 enabled:active:bg-btn/78 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent disabled:cursor-not-allowed disabled:border-line disabled:bg-transparent disabled:text-fg/35'

/** Secondary: a hairline, softly rounded. */
export const QUIET_BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-line px-5 py-3 text-[0.9rem] text-fg transition-colors duration-200 hover:border-fg/50 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent active:bg-fg/5 disabled:cursor-not-allowed disabled:text-fg/35'

/** A name field: a hairline that inks in on focus. */
export const NAME_INPUT =
  'mt-2 block w-full rounded-none border-b border-line bg-transparent pb-3 text-[1.3rem] tracking-[-0.015em] text-fg caret-accent outline-none transition-colors duration-200 placeholder:text-fg/30 focus:border-fg'

/** A small normal-case label above a section. */
export const EYEBROW = 'text-[0.82rem] text-fg-2'

/** "Old Lamplighter Ines, keeper of …" → "Old Lamplighter Ines" */
export const hostShortName = (host: string) => host.split(/,\s*|\s+[—–-]\s+/)[0]

/** "2027 prophecy" → "a 2027 prophecy", "accent wish" → "an accent wish" */
export const withArticle = (noun: string) => `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`
