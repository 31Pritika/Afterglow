import { useSyncExternalStore } from 'react'

/**
 * Afterglow's sound: everything synthesized with the Web Audio API, no files. One shared
 * AudioContext, created (or resumed) on the first user tap; nothing plays before that.
 * Every sound is soft and short, and throttled so repeated events never pile up.
 * Under automation (Playwright sets navigator.webdriver) the whole module is a silent no-op.
 */

const MASTER = 0.16
const SOUND_KEY = 'afterglow:sound'
const AMBIENCE_KEY = 'afterglow:ambience'

// C major pentatonic, C5 up: one note per seat at the table, so a filling room sounds melodic.
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51]

const silent = typeof window === 'undefined' || typeof AudioContext === 'undefined' || navigator.webdriver === true

let ctx: AudioContext | null = null
let master: GainNode | null = null
let unlocked = false

// ——— Preferences (remembered; a tiny store React can subscribe to) ———

const read = (key: string, fallback: boolean) => {
  try {
    const v = localStorage.getItem(key)
    return v === null ? fallback : v === 'on'
  } catch {
    return fallback
  }
}
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

type Prefs = { sound: boolean; ambience: boolean }
// Ambience is off by default; reduced motion is a hint to keep it off even if it was on before.
let prefs: Prefs = { sound: read(SOUND_KEY, true), ambience: read(AMBIENCE_KEY, false) && !reducedMotion() }
const subscribers = new Set<() => void>()
const setPrefs = (next: Prefs) => {
  prefs = next
  try {
    localStorage.setItem(SOUND_KEY, next.sound ? 'on' : 'off')
    localStorage.setItem(AMBIENCE_KEY, next.ambience ? 'on' : 'off')
  } catch {
    /* private mode: remembered for this page only */
  }
  if (master && ctx) master.gain.setTargetAtTime(next.sound ? MASTER : 0, ctx.currentTime, 0.05)
  syncAmbience()
  subscribers.forEach((s) => s())
}

export function useSoundPrefs() {
  const p = useSyncExternalStore(
    (s) => (subscribers.add(s), () => void subscribers.delete(s)),
    () => prefs,
  )
  return {
    ...p,
    toggleSound: () => setPrefs({ ...prefs, sound: !prefs.sound }),
    toggleAmbience: () => setPrefs({ ...prefs, ambience: !prefs.ambience }),
  }
}

// ——— The context, unlocked by the first tap ———

function unlock() {
  if (silent) return
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = prefs.sound ? MASTER : 0
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  unlocked = true
  syncAmbience()
}

if (!silent) {
  const onGesture = (e: Event) => {
    unlock()
    // Buttons and options answer with a barely-there click.
    const target = e.target instanceof Element ? e.target.closest('button, [role="button"], a[href]') : null
    if (e.type === 'pointerdown' && target && !(target as HTMLButtonElement).disabled) tap()
  }
  document.addEventListener('pointerdown', onGesture, { capture: true })
  document.addEventListener('keydown', onGesture, { capture: true })
}

/** The context to play into, or null: silent, muted or not yet unlocked. */
function live(): AudioContext | null {
  if (!ctx || !master || !unlocked || !prefs.sound || ctx.state !== 'running') return null
  return ctx
}

// ——— Throttling ———

const last: Record<string, number> = {}
const MAX_VOICES = 14
let voices = 0

function allow(kind: string, gapMs: number) {
  const now = performance.now()
  if (now - (last[kind] ?? -Infinity) < gapMs || voices >= MAX_VOICES) return false
  last[kind] = now
  return true
}

function voice(seconds: number) {
  voices++
  setTimeout(() => voices--, seconds * 1000 + 50)
}

// ——— Building blocks ———

/** One sine partial with a soft attack and an exponential tail. */
function partial(c: AudioContext, out: AudioNode, freq: number, gain: number, at: number, decay: number, type: OscillatorType = 'sine') {
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = type
  osc.frequency.value = freq
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(gain, at + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, at + decay)
  osc.connect(g).connect(out)
  osc.start(at)
  osc.stop(at + decay + 0.05)
}

/** A warm low-pass in front of the master, so nothing is ever bright or harsh. */
function warm(c: AudioContext, cutoff = 4200) {
  const f = c.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.value = cutoff
  f.Q.value = 0.3
  f.connect(master!)
  return f
}

let noise: AudioBuffer | null = null
function noiseBuffer(c: AudioContext) {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  return noise
}

const noteFor = (seat: number) => PENTATONIC[((seat % PENTATONIC.length) + PENTATONIC.length) % PENTATONIC.length]

// ——— The sounds ———

let chimeAt = 0
/** A soft bell: a lantern rises. Each seat has its own note; several at once fall into a little run. */
export function chime(seat = 0) {
  const c = live()
  if (!c || voices >= MAX_VOICES) return
  const at = Math.max(c.currentTime + 0.01, chimeAt + 0.14)
  if (at - c.currentTime > 0.8) return // a queue this long is a pile-up: drop it
  chimeAt = at
  const f = noteFor(seat)
  const out = warm(c, 3600)
  partial(c, out, f, 0.32, at, 1.4)
  partial(c, out, f * 2.003, 0.09, at, 0.7)
  partial(c, out, f * 3.01, 0.03, at, 0.35)
  voice(at - c.currentTime + 1.4)
}

/** Day → night: a slow warm swell under the sunset, about 1.2s. */
export function dusk() {
  const c = live()
  if (!c || !allow('dusk', 3000)) return
  const t = c.currentTime
  const filter = c.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 0.7
  filter.frequency.setValueAtTime(260, t)
  filter.frequency.exponentialRampToValueAtTime(1300, t + 0.8)
  filter.frequency.exponentialRampToValueAtTime(500, t + 1.6)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.22, t + 0.65)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.7)
  filter.connect(g).connect(master!)
  // D major, low and open: D3 A3 D4 F#4, each with a slightly detuned twin.
  for (const f of [146.83, 220.0, 293.66, 369.99]) {
    for (const detune of [-6, 6]) {
      const osc = c.createOscillator()
      osc.type = 'triangle'
      osc.frequency.value = f
      osc.detune.value = detune
      osc.connect(filter)
      osc.start(t)
      osc.stop(t + 1.8)
    }
  }
  voice(1.8)
}

/** The sorting burst: a richer bell, a little lower, with a soft tail. */
export function bell(seat = 0) {
  const c = live()
  if (!c || !allow('bell', 400)) return
  const t = c.currentTime + 0.01
  const f = noteFor(seat) / 2
  const out = warm(c, 3000)
  partial(c, out, f, 0.34, t, 2.6)
  partial(c, out, f * 2.0, 0.14, t, 1.8)
  partial(c, out, f * 2.76, 0.07, t, 1.2)
  partial(c, out, f * 5.4, 0.025, t, 0.6)
  partial(c, out, f * 1.5, 0.08, t + 0.06, 2.0) // a fifth, for warmth
  voice(2.7)
}

/** A spark: tiny, high, very quiet. */
export function twinkle() {
  const c = live()
  if (!c || !allow('twinkle', 140)) return
  const t = c.currentTime + 0.005
  const f = PENTATONIC[4 + Math.floor(Math.random() * 4)] * 2
  const out = warm(c, 6000)
  partial(c, out, f, 0.05, t, 0.22)
  partial(c, out, f * 1.5, 0.03, t + 0.06, 0.18)
  voice(0.3)
}

/** Buttons and options: a barely-there soft click. */
export function tap() {
  const c = live()
  if (!c || !allow('tap', 45)) return
  const t = c.currentTime
  const src = c.createBufferSource()
  src.buffer = noiseBuffer(c)
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = 1400
  f.Q.value = 1.2
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.003)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035)
  src.connect(f).connect(g).connect(master!)
  src.start(t, Math.random() * 0.5, 0.05)
  voice(0.06)
}

// ——— Ambience: a very quiet fireplace, only in rooms, only when switched on ———

let inRoom = false
let fire: { src: AudioBufferSourceNode; gain: GainNode } | null = null

/** Rooms say when they are open; the crackle plays only there. */
export function setRoomAmbience(active: boolean) {
  inRoom = active
  syncAmbience()
}

function crackleBuffer(c: AudioContext) {
  const seconds = 6
  const buf = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate)
  const d = buf.getChannelData(0)
  let brown = 0
  for (let i = 0; i < d.length; i++) {
    brown = (brown + 0.02 * (Math.random() * 2 - 1)) / 1.02 // a low, soft hiss
    d[i] = brown * 0.6
  }
  // sparse pops: short decaying clicks of random size
  const pops = 70
  for (let p = 0; p < pops; p++) {
    const start = Math.floor(Math.random() * (d.length - 2000))
    const size = 0.15 + Math.random() ** 3 * 0.85
    const len = 200 + Math.floor(Math.random() * 1400)
    for (let i = 0; i < len; i++) d[start + i] += (Math.random() * 2 - 1) * size * Math.exp((-6 * i) / len)
  }
  return buf
}

function syncAmbience() {
  const want = !!ctx && !!master && unlocked && prefs.ambience && inRoom
  if (want && !fire && ctx && master) {
    const src = ctx.createBufferSource()
    src.buffer = crackleBuffer(ctx)
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = 2200
    f.Q.value = 0.5
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 1.5)
    src.connect(f).connect(gain).connect(master)
    src.start()
    fire = { src, gain }
  } else if (!want && fire && ctx) {
    const { src, gain } = fire
    fire = null
    gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.25)
    src.stop(ctx.currentTime + 1.2)
  }
}

if (import.meta.env.DEV && !silent) (window as unknown as { __sound: object }).__sound = { chime, dusk, bell, twinkle, tap }
