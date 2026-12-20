import { constellationSpot, type Rgb } from './model'
import { bodySprite, glowSprite, mix, rgba, WHITE } from './sprites'

export type KeepsakeLantern = { id: string; name: string; rgb: Rgb }
export type KeepsakeThread = { from: string; to: string }

/**
 * The finale constellation, painted once and still, for the keepsake card: the same lanterns,
 * the same shape as the live sky, and every gift as a finished thread. Exported with the card.
 */
export function paintKeepsakeSky(canvas: HTMLCanvasElement, lanterns: KeepsakeLantern[], gifts: KeepsakeThread[]) {
  const W = canvas.clientWidth
  const H = canvas.clientHeight
  if (!W || !H) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2) * 2 // crisp in a 2× export
  canvas.width = Math.round(W * dpr)
  canvas.height = Math.round(H * dpr)
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)

  // a scatter of faint stars
  let seed = 31
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  for (let i = 0; i < Math.round((W * H) / 2400); i++) {
    ctx.globalAlpha = 0.12 + rand() * 0.4
    ctx.fillStyle = rand() > 0.8 ? '#f5c56b' : '#fbf3e8'
    ctx.beginPath()
    ctx.arc(rand() * W, rand() * H * 0.62, 0.3 + rand() * 0.7, 0, Math.PI * 2)
    ctx.fill()
  }

  const rx = W * 0.34
  const ry = H * 0.22
  const at = new Map(
    lanterns.map((l, i) => {
      const s = constellationSpot(i, lanterns.length, l.id)
      return [l.id, { x: W / 2 + s.x * rx, y: H * 0.36 + s.y * ry, l }] // in the sky, above the rooftops
    }),
  )
  const points = [...at.values()]

  // the shape they make together
  if (points.length > 1) {
    ctx.globalAlpha = 0.22
    ctx.strokeStyle = '#fbf3e8'
    ctx.lineWidth = 0.6
    ctx.beginPath()
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
    if (points.length > 2) ctx.closePath()
    ctx.stroke()
  }

  // every gift, giver → receiver
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'
  for (const g of gifts) {
    const A = at.get(g.from)
    const B = at.get(g.to)
    if (!A || !B) continue
    const cx = (A.x + B.x) / 2 + (B.y - A.y) * 0.25
    const cy = (A.y + B.y) / 2 - (B.x - A.x) * 0.25
    const grad = ctx.createLinearGradient(A.x, A.y, B.x, B.y)
    grad.addColorStop(0, rgba(A.l.rgb, 1))
    grad.addColorStop(1, rgba(B.l.rgb, 1))
    ctx.strokeStyle = grad
    for (const [width, alpha] of [
      [4, 0.14],
      [1.1, 0.8],
    ]) {
      ctx.globalAlpha = alpha
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(A.x, A.y)
      ctx.quadraticCurveTo(cx, cy, B.x, B.y)
      ctx.stroke()
    }
  }

  // the lanterns, with names
  for (const { x, y, l } of points) {
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.6
    ctx.drawImage(glowSprite(l.rgb, dpr), x - 40, y - 40, 80, 80)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.drawImage(bodySprite(l.rgb, true, dpr), x - 9, y - 11.5, 18, 23)
    ctx.fillStyle = rgba(mix(l.rgb, WHITE, 0.6), 0.85)
    ctx.font = '500 10px "Hanken Grotesk", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText(l.name.length > 12 ? `${l.name.slice(0, 11)}…` : l.name, x, y + 15)
  }
  ctx.globalAlpha = 1
}
