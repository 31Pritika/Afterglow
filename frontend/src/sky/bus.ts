import type { SkyEvent } from './model'

type Listener = (e: SkyEvent) => void
const listeners = new Set<Listener>()

/**
 * The one channel into the Lantern Sky. Room changes arrive here automatically (join, rise,
 * unmask, spark); stage screens add their own moments: `skyBus.emit({ type: 'gust' })` when a
 * twist lands, `skyBus.emit({ type: 'thread', from, to })` when a gift is given.
 */
export const skyBus = {
  emit(e: SkyEvent) {
    for (const l of listeners) l(e)
  },
  on(l: Listener) {
    listeners.add(l)
    return () => void listeners.delete(l)
  },
}

if (import.meta.env.DEV) (window as unknown as { __sky: typeof skyBus }).__sky = skyBus
