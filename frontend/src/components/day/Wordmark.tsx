import { Link } from 'react-router-dom'
import { LanternMark } from '../scene/DuskScene'

/** "Afterglow", with a small lit lantern. */
export default function Wordmark({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} aria-label="Afterglow home" className="inline-flex items-center gap-2 text-[1.02rem] font-semibold tracking-[-0.02em] text-fg">
      <LanternMark />
      Afterglow
    </Link>
  )
}

/** The page frame for daylight pages: a 12-column grid with generous margins. */
export const FRAME = 'mx-auto w-full max-w-[88rem] px-5 sm:px-8 lg:px-12'
export const GRID = 'grid grid-cols-4 gap-x-5 md:grid-cols-12 md:gap-x-6'
