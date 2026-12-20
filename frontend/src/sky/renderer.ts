import { glowSprite, bodySprite, puffSprite, mix, rgba, SMOKE, WHITE } from './sprites'
import { constellationSpot, DECOY_RGB, seedOf, type DecoyFate, type Rgb, type SkyEvent, type SkyScene } from './model'

// Canvas renderer for the Lantern Sky. One rAF loop, cached sprites, hard caps on particles.
// Reduced motion: lanterns sit still and glow; changes fade instead of travel; the loop sleeps
// whenever nothing is fading.

const TAU = Math.PI * 2
const MAX_MOTES = 70 // embers + smoke
const MAX_SPARKS = 16

// Reveal choreography, in seconds after the reveal screen appears (matches Reveal.tsx beats:
// the fake is unmasked at ~1.1s, "It never happened" at ~3.1s).
const FLICKER_AT = 1.4
const OUT_AFTER = 1.7 // flickering, then out
const BRIGHTEN_AFTER = 1.9

type Lantern = {
  id: string
  name: string
  rgb: Rgb
  order: number
  you: boolean
  risen: boolean
  lift: number
  seed: number
  seed2: number
  x: number
  y: number
  tx: number
  ty: number
  alpha: number
  bornAt: number
  pulseAt: number
  litAt: number // an ignite holds the lantern dark until then
}

type Decoy = {
  id: string
  fate: DecoyFate
  fateAt: number
  smoked: boolean
  seed: number
  seed2: number
  x: number
  y: number
  tx: number
  ty: number
  alpha: number
  removing: boolean
  light: number // last drawn brightness, 0..~1.6
}

type Spark = { rgb: Rgb; x0: number; y0: number; cx: number; cy: number; x1: number; y1: number; start: number; dur: number }
type Mote = { kind: 'ember' | 'smoke'; rgb: Rgb; x: number; y: number; vx: number; vy: number; start: number; life: number; size: number }
/** A line of light. Held threads (key set) stay until the scene drops them; others fade by endAt. */
type Thread = { from: string; to: string; start: number; endAt: number; key?: string }

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (a: number, b: number, v: number) => {
  const p = clamp01((v - a) / (b - a))
  return p * p * (3 - 2 * p)
}
const easeOut = (p: number) => 1 - (1 - p) ** 3

export class SkyRenderer {
  private ctx: CanvasRenderingContext2D
  private W = 0
  private H = 0
  private dpr = 1
  private reduced = false
  private raf = 0
  private last = 0
  private t = 0
  private kind: SkyScene['kind'] = 'none'
  private lanterns = new Map<string, Lantern>()
  private decoys = new Map<string, Decoy>()
  private sparks: Spark[] = []
  private motes: Mote[] = []
  private threads: Thread[] = []
  private gustAt = -1e9
  private gusts = 0
  private constellation = false
  private ceiling: number | undefined
  private constellationAt = -1e9
  private stars: HTMLCanvasElement | null = null
  private sparksShown = 0
  private bursts = 0
  private truth = ''
  private destroyed = false

  private canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
  }

  // ——— Inputs ———

  setReduced(reduced: boolean) {
    this.reduced = reduced
    this.wake()
  }

  resize(W: number, H: number, dpr: number) {
    if (W === this.W && H === this.H && dpr === this.dpr) return
    this.W = W
    this.H = H
    this.dpr = dpr
    this.canvas.width = Math.round(W * dpr)
    this.canvas.height = Math.round(H * dpr)
    this.stars = this.paintStars()
    this.layout()
    // A new window size (a rotated phone) places everything at once rather than gliding there.
    for (const l of this.lanterns.values()) {
      l.x = l.tx
      l.y = l.ty
    }
    for (const d of this.decoys.values()) if (!d.removing) {
      d.x = d.tx
      d.y = d.ty
    }
    this.wake()
  }

  setScene(scene: SkyScene) {
    const t = this.now()
    // A first scene, or the join screen turning into the room: everyone appears where they are.
    const quiet = this.kind === 'none' || this.kind !== scene.kind
    const firstEver = this.kind === 'none'
    const byOrder = new Map([...this.lanterns.values()].map((l) => [l.order, l]))
    const next = new Map<string, Lantern>()
    for (const s of scene.lanterns) {
      const twin = quiet ? byOrder.get(s.order) : undefined
      const l: Lantern = this.lanterns.get(s.id) ?? {
        ...s,
        lift: s.lift ?? (s.risen ? 1 : 0),
        seed: seedOf(s.id),
        seed2: seedOf(s.id, 7),
        x: twin?.x ?? NaN,
        y: twin?.y ?? NaN,
        tx: 0,
        ty: 0,
        alpha: firstEver || twin ? 1 : 0,
        bornAt: -1e9,
        pulseAt: -1e9,
        litAt: -1e9,
      }
      Object.assign(l, { name: s.name, rgb: s.rgb, order: s.order, you: s.you, risen: s.risen, lift: s.lift ?? (s.risen ? 1 : 0) })
      next.set(s.id, l)
    }
    this.lanterns = next

    const live = new Set(scene.decoys.map((d) => d.id))
    for (const d of this.decoys.values()) if (!live.has(d.id)) d.removing = true
    for (const s of scene.decoys) {
      const d = this.decoys.get(s.id)
      if (!d) {
        this.decoys.set(s.id, {
          id: s.id,
          fate: s.fate,
          fateAt: -1e9, // a fate we arrive in is already settled; an unmask event replays it
          smoked: true,
          seed: seedOf(s.id),
          seed2: seedOf(s.id, 3),
          x: quiet ? NaN : this.W / 2 + (seedOf(s.id, 5) - 0.5) * 60,
          y: quiet ? NaN : this.H * 0.92,
          tx: 0,
          ty: 0,
          alpha: quiet ? 1 : 0,
          removing: false,
          light: 1,
        })
      } else if (d.fate !== s.fate) {
        d.fate = s.fate
        d.fateAt = -1e9
        d.smoked = true
      }
    }
    // The finale: lanterns gather into a constellation; then each gift is drawn, one after another.
    if (scene.constellation && !this.constellation) {
      this.constellationAt = quiet ? -1e9 : t
      for (const th of this.threads) if (th.key) th.endAt = t // redraw every gift in order
    }
    this.constellation = scene.constellation
    this.ceiling = scene.ceiling
    const wanted = new Map(scene.threads.map((th) => [`${th.from}>${th.to}`, th]))
    for (const th of this.threads) if (th.key && !wanted.has(th.key) && th.endAt === Infinity) th.endAt = t + 1.2
    let k = 0
    for (const [key, th] of wanted) {
      if (this.threads.some((x) => x.key === key && x.endAt === Infinity)) continue
      const delay = scene.constellation ? 2.6 + k++ * 1.6 : 0.8
      this.threads.push({ from: th.from, to: th.to, key, endAt: Infinity, start: quiet ? -1e9 : t + (this.reduced ? 0 : delay) })
    }
    this.kind = scene.kind
    this.layout()
    this.t = t
    this.wake()
  }

  handle(e: SkyEvent) {
    const t = this.now()
    switch (e.type) {
      case 'join': {
        const l = this.lanterns.get(e.id)
        if (l) {
          l.bornAt = this.reduced ? -1e9 : t
          if (!this.reduced) l.alpha = 0
        }
        break
      }
      case 'rise': {
        const l = this.lanterns.get(e.id)
        if (l && !this.reduced) for (let i = 0; i < 4; i++) this.ember(l.rgb, l.x + (Math.random() - 0.5) * 8, l.y + 9, (Math.random() - 0.5) * 14, 10 + Math.random() * 16, 1.6)
        break
      }
      case 'unmask': {
        const at = t + (this.reduced ? 0.15 : FLICKER_AT)
        for (const d of this.decoys.values()) {
          d.fateAt = at
          d.smoked = this.reduced
        }
        break
      }
      case 'spark': {
        const target = e.toPlayer ? this.lanterns.get(e.toPlayer) : undefined
        this.spark(e.playerId, target ? { x: this.pos(target).x, y: this.pos(target).y - 4 } : e.to)
        break
      }
      case 'burst': {
        const l = this.lanterns.get(e.id)
        if (!l) break
        this.bursts++
        if (this.reduced) {
          l.pulseAt = t
          break
        }
        l.bornAt = t // the bloom, in its new colour
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU + Math.random() * 0.4
          const v = 26 + Math.random() * 36
          this.ember(l.rgb, l.x, l.y, Math.cos(a) * v, Math.sin(a) * v - 10, 1.3 + Math.random() * 0.8)
        }
        break
      }
      case 'ignite': {
        // Day has just dimmed to night: the lanterns light one by one, in seat order.
        const ls = [...this.lanterns.values()].sort((a, b) => a.order - b.order)
        ls.forEach((l, i) => {
          l.alpha = 0
          l.litAt = this.reduced ? t : t + i * 0.16
          l.bornAt = this.reduced ? -1e9 : l.litAt
        })
        break
      }
      case 'gust':
        this.gusts++
        if (!this.reduced) this.gustAt = t
        break
      case 'thread':
        if (this.lanterns.has(e.from) && this.lanterns.has(e.to)) this.threads.push({ from: e.from, to: e.to, start: t, endAt: t + 5.6 })
        break
    }
    this.wake()
  }

  destroy() {
    this.destroyed = true
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  // ——— Layout ———

  private horizonY() {
    return this.H - Math.max(96, this.H * 0.115) // just above the rooftops
  }

  private layout() {
    const { W, H } = this
    if (!W) return
    const ls = [...this.lanterns.values()].sort((a, b) => a.order - b.order)
    const n = Math.max(ls.length, 1)
    const spread = Math.min(W * 0.86, 760)
    const left = (W - spread) / 2
    const gap = spread / n
    const horizon = this.horizonY()
    ls.forEach((l, i) => {
      const slot = left + gap * (i + 0.5)
      if (this.constellation) {
        const spot = constellationSpot(i, ls.length, l.id)
        l.tx = W / 2 + spot.x * Math.min(W * 0.36, 300)
        l.ty = H * 0.3 + spot.y * Math.min(H * 0.14, 130)
      } else {
        // the horizon at lift 0, its own spot high in the sky at lift 1, a step between for each answer
        const low = horizon - (n > 4 && i % 2 ? 14 : 0) // stagger so names don't touch
        const high = this.ceiling === undefined ? H * (0.22 + l.seed * 0.17) : H * (this.ceiling + l.seed * 0.07)
        const k = clamp01(l.lift)
        l.tx = slot + (l.seed2 - 0.5) * gap * 0.6 * k
        l.ty = low + (high - low) * k
      }
      if (Number.isNaN(l.x)) {
        l.x = l.tx
        l.y = l.ty
      }
    })
    const ds = [...this.decoys.values()].filter((d) => !d.removing)
    const m = Math.max(ds.length, 1)
    const spreadD = Math.min(W * 0.76, 620)
    const leftD = (W - spreadD) / 2
    ds.forEach((d, i) => {
      d.tx = leftD + (spreadD / m) * (i + 0.5) + (d.seed - 0.5) * 14
      d.ty = H * (0.1 + d.seed2 * 0.085)
      if (Number.isNaN(d.x)) {
        d.x = d.tx
        d.y = d.ty
      }
    })
    for (const d of this.decoys.values()) if (d.removing) d.ty = -60
  }

  // ——— Effects ———

  private spark(playerId: string, to?: { x: number; y: number }) {
    const l = this.lanterns.get(playerId)
    if (!l) return
    this.sparksShown++
    const t = this.now()
    if (this.reduced) {
      l.pulseAt = t
      return
    }
    if (this.sparks.length >= MAX_SPARKS) this.sparks.shift()
    const x0 = l.x
    const y0 = l.y - 12
    const x1 = to ? to.x : x0 + (Math.random() - 0.5) * 130
    const y1 = to ? to.y : y0 - this.H * (0.26 + Math.random() * 0.12)
    const dist = Math.hypot(x1 - x0, y1 - y0)
    this.sparks.push({
      rgb: l.rgb,
      x0,
      y0,
      x1,
      y1,
      cx: x0 + (x1 - x0) * 0.15 + (Math.random() - 0.5) * 70,
      cy: y0 + (y1 - y0) * 0.75,
      start: t,
      dur: Math.min(1.5, Math.max(0.75, dist / 340)),
    })
  }

  private ember(rgb: Rgb, x: number, y: number, vx: number, vy: number, life: number) {
    if (this.motes.length >= MAX_MOTES) return
    this.motes.push({ kind: 'ember', rgb, x, y, vx, vy, start: this.t, life, size: 0.8 + Math.random() * 0.9 })
  }

  private smoke(x: number, y: number) {
    for (let i = 0; i < 9 && this.motes.length < MAX_MOTES; i++) {
      this.motes.push({
        kind: 'smoke',
        rgb: SMOKE,
        x: x + (Math.random() - 0.5) * 4,
        y: y - 4,
        vx: (Math.random() - 0.5) * 8,
        vy: -(14 + Math.random() * 16),
        start: this.t + i * 0.12,
        life: 2.4 + Math.random() * 0.8,
        size: 3 + Math.random() * 2,
      })
    }
  }

  // ——— Loop ———

  private now() {
    return performance.now() / 1000
  }

  private wake() {
    if (this.raf || !this.W || this.destroyed) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  private frame = (ms: number) => {
    this.raf = 0
    const dt = Math.min(0.05, Math.max(0, (ms - this.last) / 1000))
    this.last = ms
    this.t = ms / 1000
    const busy = this.update(dt)
    this.draw()
    this.report()
    if (!this.reduced || busy) this.raf = requestAnimationFrame(this.frame)
  }

  /** Moves everything; returns whether anything is still changing (for reduced motion). */
  private update(dt: number): boolean {
    const t = this.t
    let busy = false
    const follow = (k: number) => 1 - Math.exp(-dt * k)
    for (const l of this.lanterns.values()) {
      if (this.reduced) {
        l.x = l.tx
        l.y = l.ty
      } else {
        l.x += (l.tx - l.x) * follow(0.9)
        l.y += (l.ty - l.y) * follow(l.ty < l.y ? 0.6 : 0.9) // rise slowly, settle a little quicker
      }
      if (l.alpha < 1 && t >= l.litAt) {
        l.alpha = Math.min(1, l.alpha + dt / (this.reduced ? 0.4 : 0.9))
        busy = true
      }
      if (t - l.pulseAt < 0.8) busy = true
    }
    for (const d of this.decoys.values()) {
      if (this.reduced) {
        d.x = d.tx
        d.y = d.removing ? d.y : d.ty
      } else {
        d.x += (d.tx - d.x) * follow(0.8)
        d.y += (d.ty - d.y) * follow(d.removing ? 0.35 : 0.7)
      }
      const target = d.removing ? 0 : 1
      if (d.alpha !== target) {
        d.alpha = d.alpha < target ? Math.min(1, d.alpha + dt / 1.2) : Math.max(0, d.alpha - dt / 2.2)
        busy = true
      }
      if (d.removing && d.alpha <= 0) this.decoys.delete(d.id)
      if (t - d.fateAt < BRIGHTEN_AFTER + 2.5) busy = true
      if (!d.smoked && d.fate === 'fake' && t - d.fateAt >= OUT_AFTER) {
        d.smoked = true
        this.smoke(d.x, d.y - 6)
      }
    }
    for (const m of this.motes) {
      if (t < m.start) continue
      m.x += m.vx * dt
      m.y += m.vy * dt
      if (m.kind === 'smoke') m.vx += Math.sin((t - m.start) * 2.2 + m.size) * 10 * dt // curl
      else m.vy -= 6 * dt
    }
    this.motes = this.motes.filter((m) => t - m.start < m.life)
    const ended = this.sparks.filter((s) => t - s.start >= s.dur)
    for (const s of ended) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + Math.random()
        const v = 18 + Math.random() * 30
        this.ember(s.rgb, s.x1, s.y1, Math.cos(a) * v, Math.sin(a) * v - 8, 0.9 + Math.random() * 0.5)
      }
    }
    if (ended.length) this.sparks = this.sparks.filter((s) => t - s.start < s.dur)
    this.threads = this.threads.filter((th) => t < th.endAt)
    const threadsMoving = this.threads.some((th) => th.endAt !== Infinity || t - th.start < 1.6)
    if (t - this.constellationAt < 4) busy = true
    return busy || this.motes.length > 0 || this.sparks.length > 0 || threadsMoving
  }

  // ——— Drawing ———

  private draw() {
    const { ctx, W, H, t } = this
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    if (this.stars) ctx.drawImage(this.stars, 0, 0, W, H)

    const g = t - this.gustAt
    const gust = g < 2.2 ? Math.exp(-g * 2.2) : 0
    if (gust) ctx.translate(Math.sin(g * 38) * 3 * gust, Math.cos(g * 31) * 2 * gust)

    this.drawConstellation()
    this.drawThreads()
    for (const d of this.decoys.values()) this.drawDecoy(d, gust, g)
    for (const l of [...this.lanterns.values()].sort((a, b) => b.y - a.y)) this.drawLantern(l, gust, g)
    this.drawMotes()
    this.drawSparks()
  }

  /** Where a lantern is drawn this frame: target-eased position plus bob, drift and gust. */
  private pos(l: Lantern, gust = 0, g = 0) {
    const horizon = this.horizonY()
    if (this.reduced) return { x: l.x, y: l.y, tilt: 0 }
    const high = clamp01((horizon - l.y) / (horizon - this.H * 0.3))
    const t = this.t
    const sway = gust ? Math.sin(g * 14 + l.seed * 3) * 16 * gust : 0
    return {
      x: l.x + Math.sin(t * 0.33 + l.seed2 * TAU) * 7 * high + sway,
      y: l.y + Math.sin(t * (1.1 - 0.6 * high) + l.seed * TAU) * (2.5 + 4.5 * high),
      tilt: sway * 0.03 + Math.sin(t * 0.7 + l.seed * TAU) * 0.04 * high,
    }
  }

  private drawLantern(l: Lantern, gust: number, g: number) {
    const { ctx, t } = this
    const { x, y, tilt } = this.pos(l, gust, g)
    const born = clamp01((t - l.bornAt) / 1.8)
    const blooming = born < 1
    const light = blooming ? smooth(0, 0.45, born) : 1
    const flicker = this.reduced ? 1 : 0.9 + 0.06 * Math.sin(t * 7.3 + l.seed * 40) + 0.04 * Math.sin(t * 12.7 + l.seed2 * 17)
    const pulse = Math.max(0, 1 - (t - l.pulseAt) / 0.8)
    // the bloom: the glow swells past its resting size, then settles
    const swell = blooming ? 1 + 1.6 * Math.sin(Math.PI * smooth(0.1, 1, born)) : 1
    const glowSize = 92 * swell * (1 + pulse * 0.6)

    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = l.alpha * light * flicker * (0.5 + pulse * 0.35)
    ctx.drawImage(glowSprite(l.rgb, this.dpr), x - glowSize / 2, y - glowSize / 2, glowSize, glowSize)
    if (blooming) {
      ctx.globalAlpha = (1 - born) * 0.4 * l.alpha
      ctx.strokeStyle = rgba(mix(l.rgb, WHITE, 0.4), 1)
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(x, y, 10 + 70 * easeOut(born), 0, TAU)
      ctx.stroke()
    }
    ctx.globalCompositeOperation = 'source-over'
    this.drawBody(l.rgb, x, y, 1, tilt, l.alpha, light * flicker)

    if (l.name) {
      // high in the sky a name drifts behind the words, so it quiets down
      const high = clamp01((this.horizonY() - l.y) / (this.H * 0.2))
      ctx.globalAlpha = l.alpha * (l.you ? 0.85 : 0.55) * (1 - high * 0.45)
      ctx.fillStyle = '#fbf3e8'
      ctx.font = '500 10px "Hanken Grotesk", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.fillText(l.name.length > 10 ? `${l.name.slice(0, 9)}…` : l.name, x, y + 15)
    }
    ctx.globalAlpha = 1
  }

  private decoyLight(d: Decoy): number {
    const dt = this.t - d.fateAt
    if (d.fate === 'floating' || dt < 0) return 1
    if (d.fate === 'real') return 1 + 0.6 * smooth(this.reduced ? 0 : BRIGHTEN_AFTER, this.reduced ? 0.4 : BRIGHTEN_AFTER + 1.3, dt)
    if (this.reduced) return 1 - smooth(0, 0.4, dt)
    if (dt < OUT_AFTER) {
      // the gutter: an uneven flicker that gets worse
      const k = dt / OUT_AFTER
      const n = Math.sin(dt * 31) * Math.sin(dt * 17.3 + 1) * Math.sin(dt * 7.1 + 2)
      return Math.max(0.08, 1 - k * 0.5 + n * (0.3 + k * 0.6))
    }
    return Math.max(0, 0.15 * (1 - (dt - OUT_AFTER) / 0.25))
  }

  private drawDecoy(d: Decoy, gust: number, g: number) {
    const { ctx, t } = this
    const light = this.decoyLight(d)
    d.light = light
    const bob = this.reduced ? 0 : Math.sin(t * 0.6 + d.seed * TAU) * 4
    const sway = gust ? Math.sin(g * 14 + d.seed * 3) * 12 * gust : 0
    const x = d.x + sway + (this.reduced ? 0 : Math.sin(t * 0.27 + d.seed2 * TAU) * 5)
    const y = d.y + bob
    // a lantern that has gone out fades from the sky as a dark shape
    const gone = d.fate === 'fake' ? smooth(OUT_AFTER, OUT_AFTER + 3.5, t - d.fateAt) * (this.reduced ? 0 : 1) : 0
    const a = d.alpha * (1 - gone * 0.9)
    const flicker = this.reduced ? 1 : 0.92 + 0.08 * Math.sin(t * 6.1 + d.seed * 30)
    if (light > 0.02) {
      const size = 62 * (light > 1 ? 1 + (light - 1) * 0.9 : 1)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = a * Math.min(light, 1.6) * flicker * 0.42
      ctx.drawImage(glowSprite(DECOY_RGB, this.dpr), x - size / 2, y - size / 2, size, size)
      ctx.globalCompositeOperation = 'source-over'
    }
    this.drawBody(DECOY_RGB, x, y, 0.62, sway * 0.03, a, Math.min(1, light))
    ctx.globalAlpha = 1
  }

  /** The paper lantern itself: an unlit silhouette, with the lit body over it at `light`. */
  private drawBody(rgb: Rgb, x: number, y: number, scale: number, tilt: number, alpha: number, light: number) {
    const { ctx } = this
    const w = 22 * scale
    const h = 28 * scale
    if (tilt) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(tilt)
      x = 0
      y = 0
    }
    if (light < 0.98) {
      ctx.globalAlpha = alpha
      ctx.drawImage(bodySprite(rgb, false, this.dpr), x - w / 2, y - h / 2, w, h)
    }
    ctx.globalAlpha = alpha * clamp01(light)
    ctx.drawImage(bodySprite(rgb, true, this.dpr), x - w / 2, y - h / 2, w, h)
    if (tilt) ctx.restore()
  }

  private drawSparks() {
    const { ctx, t } = this
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    for (const s of this.sparks) {
      const p = clamp01((t - s.start) / s.dur)
      const at = (q: number) => {
        const e = easeOut(clamp01(q))
        const u = 1 - e
        return [u * u * s.x0 + 2 * u * e * s.cx + e * e * s.x1, u * u * s.y0 + 2 * u * e * s.cy + e * e * s.y1]
      }
      let [px, py] = at(p)
      for (let k = 1; k <= 6; k++) {
        const [qx, qy] = at(p - k * 0.04)
        ctx.globalAlpha = 0.5 * (1 - k / 7)
        ctx.strokeStyle = rgba(s.rgb, 1)
        ctx.lineWidth = 2.2 * (1 - k / 8)
        ctx.beginPath()
        ctx.moveTo(px, py)
        ctx.lineTo(qx, qy)
        ctx.stroke()
        px = qx
        py = qy
      }
      const [hx, hy] = at(p)
      ctx.globalAlpha = 0.9
      ctx.drawImage(glowSprite(s.rgb, this.dpr), hx - 13, hy - 13, 26, 26)
      ctx.fillStyle = rgba(WHITE, 1)
      ctx.beginPath()
      ctx.arc(hx, hy, 1.3, 0, TAU)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }

  private drawMotes() {
    const { ctx, t } = this
    for (const m of this.motes) {
      const age = t - m.start
      if (age < 0) continue
      const p = age / m.life
      if (m.kind === 'smoke') {
        const size = m.size + p * 16
        ctx.globalAlpha = 0.28 * Math.sin(Math.PI * Math.min(1, p * 1.4)) * (1 - p)
        ctx.drawImage(puffSprite(this.dpr), m.x - size, m.y - size, size * 2, size * 2)
      } else {
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = 0.9 * (1 - p)
        const size = m.size * 6
        ctx.drawImage(glowSprite(m.rgb, this.dpr), m.x - size / 2, m.y - size / 2, size, size)
        ctx.globalCompositeOperation = 'source-over'
      }
    }
    ctx.globalAlpha = 1
  }

  /** Faint lines joining the lanterns in order: the shape they make together. */
  private drawConstellation() {
    if (!this.constellation) return
    const { ctx, t } = this
    const ls = [...this.lanterns.values()].sort((a, b) => a.order - b.order)
    if (ls.length < 2) return
    const shown = this.reduced ? 1 : smooth(2, 4, t - this.constellationAt)
    if (!shown) return
    ctx.globalAlpha = 0.2 * shown
    ctx.strokeStyle = '#fbf3e8'
    ctx.lineWidth = 0.7
    ctx.beginPath()
    ls.forEach((l, i) => {
      const p = this.pos(l)
      if (i === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    })
    if (ls.length > 2) ctx.closePath()
    ctx.stroke()
    ctx.globalAlpha = 1
  }

  private drawThreads() {
    const { ctx, t } = this
    for (const th of this.threads) {
      const a = this.lanterns.get(th.from)
      const b = this.lanterns.get(th.to)
      if (!a || !b) continue
      const A = this.pos(a)
      const B = this.pos(b)
      const age = t - th.start
      if (age < 0) continue
      const drawn = this.reduced ? 1 : easeOut(clamp01(age / 1.4))
      const ending = th.endAt === Infinity ? 0 : smooth(th.endAt - 1.2, th.endAt, t)
      const fade = Math.min(this.reduced ? clamp01(age / 0.4) : 1, 1 - ending)
      const cx = (A.x + B.x) / 2
      const cy = Math.min(A.y, B.y) - 60 - Math.abs(A.x - B.x) * 0.15
      const grad = ctx.createLinearGradient(A.x, A.y, B.x, B.y)
      grad.addColorStop(0, rgba(a.rgb, 1))
      grad.addColorStop(1, rgba(b.rgb, 1))
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = grad
      ctx.lineCap = 'round'
      const steps = 28
      const pt = (q: number) => {
        const u = 1 - q
        return [u * u * A.x + 2 * u * q * cx + q * q * B.x, u * u * (A.y - 6) + 2 * u * q * cy + q * q * (B.y - 6)]
      }
      for (const [width, alpha] of [
        [5, 0.12],
        [1.3, 0.75],
      ]) {
        ctx.globalAlpha = alpha * fade
        ctx.lineWidth = width
        ctx.beginPath()
        for (let i = 0; i <= steps; i++) {
          const [x, y] = pt((i / steps) * drawn)
          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
      if (drawn < 1) {
        const [hx, hy] = pt(drawn)
        ctx.globalAlpha = fade
        ctx.drawImage(glowSprite(mix(a.rgb, b.rgb, drawn), this.dpr), hx - 14, hy - 14, 28, 28)
      }
      ctx.globalCompositeOperation = 'source-over'
    }
    ctx.globalAlpha = 1
  }

  private paintStars() {
    const { W, H, dpr } = this
    const s = document.createElement('canvas')
    s.width = Math.round(W * dpr)
    s.height = Math.round(H * dpr)
    const c = s.getContext('2d')!
    c.scale(dpr, dpr)
    let seed = 2027
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
    const count = Math.min(110, Math.round((W * H) / 7000))
    for (let i = 0; i < count; i++) {
      const y = rand() ** 1.6 * H * 0.7 // denser high up, thinning toward the horizon glow
      const x = rand() * W
      const r = 0.35 + rand() * 0.75
      c.globalAlpha = (0.12 + rand() * 0.45) * (1 - y / (H * 0.8))
      c.fillStyle = rand() > 0.8 ? '#f5c56b' : '#fbf3e8'
      c.beginPath()
      c.arc(x, y, r, 0, TAU)
      c.fill()
    }
    return s
  }

  // ——— What the sky shows, for tests and debugging (written only when it changes) ———

  private report() {
    const horizon = this.horizonY()
    const risen = [...this.lanterns.values()].filter((l) => horizon - l.y > this.H * 0.2).map((l) => l.id)
    const lit = [...this.lanterns.values()].filter((l) => l.alpha > 0.5).length
    const out = [...this.decoys.values()].filter((d) => d.fate === 'fake' && d.light < 0.05).map((d) => d.id)
    const bright = [...this.decoys.values()].filter((d) => d.light > 1.3).length
    const drawn = this.threads.filter((th) => th.key && th.endAt === Infinity && this.t - th.start >= 1.4).length
    const truth = `${risen.join(' ')}|${lit}|${out.join(' ')}|${bright}|${this.sparksShown}|${this.decoys.size}|${this.gusts}|${drawn}|${this.constellation}|${this.bursts}`
    if (truth === this.truth) return
    this.truth = truth
    Object.assign(this.canvas.dataset, {
      risen: risen.join(' '),
      lit: String(lit),
      out: out.join(' '),
      bright: String(bright),
      sparks: String(this.sparksShown),
      gusts: String(this.gusts),
      threads: String(drawn),
      constellation: String(this.constellation),
      decoys: String(this.decoys.size),
      bursts: String(this.bursts),
    })
  }
}
