import type { PublicRoomView, RoomView } from '../lib/api'

// The Lantern Sky is drawn only from the room view: this file turns a view into a scene, and the
// difference between two scenes into events. No timers, no AI, no network.

/** Warm hues, one per seat at the table (join order). Eight players, eight lanterns. */
export const HUES = [
  { name: 'amber', rgb: [242, 160, 61] },
  { name: 'rose', rgb: [238, 139, 155] },
  { name: 'gold', rgb: [243, 211, 106] },
  { name: 'coral', rgb: [244, 123, 94] },
  { name: 'ivory', rgb: [244, 230, 198] },
  { name: 'copper', rgb: [214, 112, 64] },
  { name: 'apricot', rgb: [248, 185, 139] },
  { name: 'ruby', rgb: [226, 92, 78] },
] as const
export type Rgb = readonly [number, number, number]
/** The unlabelled decoy lanterns share one pale, anonymous light. */
export const DECOY_RGB: Rgb = [246, 226, 190]

export type SkyLantern = {
  id: string
  /** Empty on the join screen, where only the count is public. */
  name: string
  rgb: Rgb
  order: number
  you: boolean
  /** Answered the current stage: high in the sky. Otherwise low on the horizon. */
  risen: boolean
}

/** floating: unlabelled, before the reveal. fake: goes out. real: burns brighter. */
export type DecoyFate = 'floating' | 'fake' | 'real'
export type SkyDecoy = { id: string; fate: DecoyFate }

export type SkyScene = {
  kind: 'none' | 'public' | 'player'
  lanterns: SkyLantern[]
  decoys: SkyDecoy[]
}

export const EMPTY_SKY: SkyScene = { kind: 'none', lanterns: [], decoys: [] }

/**
 * Everything the sky can do. join/rise/unmask come from comparing views; spark from the room's
 * spark list or a local tap; gust (a twist arrives) and thread (a gift from one player to another)
 * are emitted by the stage screens that need them.
 */
export type SkyEvent =
  | { type: 'join'; id: string }
  | { type: 'rise'; id: string }
  | { type: 'unmask'; fakeId: string }
  | { type: 'spark'; playerId: string; to?: { x: number; y: number } }
  | { type: 'gust' }
  | { type: 'thread'; from: string; to: string }

export function deriveSky(view: RoomView | PublicRoomView | null): SkyScene {
  if (!view) return EMPTY_SKY
  if (view.kind === 'public') {
    return {
      kind: 'public',
      lanterns: Array.from({ length: view.player_count }, (_, i) => ({
        id: `seat-${i}`,
        name: '',
        rgb: HUES[i % HUES.length].rgb,
        order: i,
        you: false,
        risen: false,
      })),
      decoys: [],
    }
  }
  const answered = new Set(view.phase === 'lobby' ? [] : view.submitted)
  const lanterns = view.players.map((p, i) => ({
    id: p.id,
    name: p.name,
    rgb: HUES[i % HUES.length].rgb,
    order: i,
    you: p.id === view.you.id,
    risen: answered.has(p.id),
  }))
  let decoys: SkyDecoy[] = []
  if (view.reveal) decoys = view.reveal.entries.map((e) => ({ id: e.id, fate: e.is_fake ? 'fake' : 'real' }))
  else if (view.entries) decoys = view.entries.map((e) => ({ id: e.id, fate: 'floating' }))
  return { kind: 'player', lanterns, decoys }
}

/** What changed between two scenes, as events. A first scene (or a public→player switch) is a
 * quiet sync: no blooms for people who were already there, except your own lantern on joining. */
export function diffSky(prev: SkyScene, next: SkyScene): SkyEvent[] {
  if (prev.kind === 'none') return []
  if (prev.kind !== next.kind) return next.lanterns.filter((l) => l.you).map((l) => ({ type: 'join', id: l.id }))
  const events: SkyEvent[] = []
  const before = new Map(prev.lanterns.map((l) => [l.id, l]))
  for (const l of next.lanterns) {
    const old = before.get(l.id)
    if (!old) events.push({ type: 'join', id: l.id })
    else if (l.risen && !old.risen) events.push({ type: 'rise', id: l.id })
  }
  const fake = next.decoys.find((d) => d.fate === 'fake')
  const wasFake = prev.decoys.some((d) => d.fate === 'fake')
  if (fake && !wasFake && prev.decoys.length > 0) events.push({ type: 'unmask', fakeId: fake.id })
  return events
}

/** Taps on these never become sparks: controls, and the words themselves. */
const NOT_SKY = 'a,button,input,textarea,select,label,summary,[role="button"],[contenteditable],p,h1,h2,h3,h4,li,blockquote,figure,[data-no-spark]'

export function isEmptySky(target: EventTarget | null): boolean {
  return target instanceof Element && !target.closest(NOT_SKY)
}

/** Small stable hash → [0, 1), so each lantern keeps its own place in the sky. */
export function seedOf(id: string, salt = 0): number {
  let h = 2166136261 ^ salt
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return ((h >>> 0) % 10000) / 10000
}
