import type { Rgb } from './model'

// Sprites shared by the live sky and the keepsake: cached per hue and pixel ratio.

export const GLOW_PX = 128 // glow sprite size in CSS px (drawn scaled)
export const rgba = ([r, g, b]: Rgb, a: number) => `rgba(${r},${g},${b},${a})`
export const mix = ([r, g, b]: Rgb, [r2, g2, b2]: Rgb, k: number): Rgb => [r + (r2 - r) * k, g + (g2 - g) * k, b + (b2 - b) * k]
export const WHITE: Rgb = [255, 247, 232]
export const SOOT: Rgb = [46, 30, 22]
export const SMOKE: Rgb = [176, 160, 148]

const cache = new Map<string, HTMLCanvasElement>()

function sprite(key: string, dpr: number, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
const k = `${key}@${dpr}`
let s = cache.get(k)
if (!s) {
  s = document.createElement('canvas')
  s.width = Math.ceil(w * dpr)
  s.height = Math.ceil(h * dpr)
  const c = s.getContext('2d')!
  c.scale(dpr, dpr)
  paint(c)
  cache.set(k, s)
}
return s
}

/** A soft round light, GLOW_PX across. */
export function glowSprite(rgb: Rgb, dpr: number) {
  const key = `g${rgb.map(Math.round).join(',')}`
  return sprite(key, dpr, GLOW_PX, GLOW_PX, (c) => {
    const r = GLOW_PX / 2
    const g = c.createRadialGradient(r, r, 0, r, r, r)
    g.addColorStop(0, rgba(mix(rgb, WHITE, 0.3), 1))
    g.addColorStop(0.18, rgba(rgb, 0.55))
    g.addColorStop(0.5, rgba(rgb, 0.12))
    g.addColorStop(1, rgba(rgb, 0))
    c.fillStyle = g
    c.fillRect(0, 0, GLOW_PX, GLOW_PX)
  })
}

export function puffSprite(dpr: number) {
  return sprite('smoke', dpr, 32, 32, (c) => {
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16)
    g.addColorStop(0, rgba(SMOKE, 0.9))
    g.addColorStop(1, rgba(SMOKE, 0))
    c.fillStyle = g
    c.fillRect(0, 0, 32, 32)
  })
}

/** The paper lantern, 22×28 CSS px: lit, or a dark silhouette. */
export function bodySprite(rgb: Rgb, lit: boolean, dpr: number) {
  const key = `b${lit ? 1 : 0}${rgb.join(',')}`
  return sprite(key, dpr, 22, 28, (c) => {
    c.translate(11, 14)
    const shape = () => {
      c.beginPath()
      c.moveTo(-4.6, -8.5)
      c.bezierCurveTo(-9.6, -6.5, -9.6, 6.5, -4.6, 8.5)
      c.lineTo(4.6, 8.5)
      c.bezierCurveTo(9.6, 6.5, 9.6, -6.5, 4.6, -8.5)
      c.closePath()
    }
    shape()
    if (lit) {
      const g = c.createRadialGradient(0, 2, 0.5, 0, 1, 10)
      g.addColorStop(0, rgba(mix(rgb, WHITE, 0.85), 1))
      g.addColorStop(0.45, rgba(mix(rgb, WHITE, 0.25), 1))
      g.addColorStop(1, rgba(mix(rgb, SOOT, 0.35), 1))
      c.fillStyle = g
    } else {
      c.fillStyle = rgba(mix(rgb, SOOT, 0.82), 0.95)
    }
    c.fill()
    // paper ribs
    c.strokeStyle = rgba(mix(rgb, SOOT, lit ? 0.45 : 0.6), lit ? 0.45 : 0.6)
    c.lineWidth = 0.6
    for (const k of [-1, 1]) {
      c.beginPath()
      c.moveTo(k * 2.2, -8.3)
      c.quadraticCurveTo(k * 4.8, 0, k * 2.2, 8.3)
      c.stroke()
    }
    // cap and rim
    c.fillStyle = rgba(SOOT, 0.95)
    c.fillRect(-3.8, -10, 7.6, 1.8)
    c.fillRect(-3.4, 8.2, 6.8, 1.5)
  })
}
