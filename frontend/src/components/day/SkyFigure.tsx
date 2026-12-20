import { useEffect, useRef } from 'react'
import type { Rgb } from '../../sky/model'
import { bodySprite, glowSprite, mix, rgba, WHITE } from '../../sky/sprites'

// A small live preview of the room's sky for the landing page: four lanterns rising slowly,
// one per person, on a loop. Purely decorative; the caption says what it shows.
const LANTERNS: { name: string; rgb: Rgb; lane: number; period: number; phase: number }[] = [
  { name: 'Asha', rgb: [242, 160, 61], lane: 0.22, period: 26, phase: 0.1 },
  { name: 'Ravi', rgb: [238, 139, 155], lane: 0.45, period: 31, phase: 0.55 },
  { name: 'Mira', rgb: [243, 211, 106], lane: 0.66, period: 28, phase: 0.32 },
  { name: 'Dad', rgb: [244, 123, 94], lane: 0.84, period: 34, phase: 0.8 },
]

export default function SkyFigure() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let W = 0
    let H = 0
    let dpr = 1
    let raf = 0
    const start = performance.now()

    const stars: { x: number; y: number; r: number; a: number }[] = []
    let seed = 11
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
    for (let i = 0; i < 46; i++) stars.push({ x: rand(), y: rand() ** 1.4 * 0.8, r: 0.3 + rand() * 0.6, a: 0.12 + rand() * 0.35 })

    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = canvas.clientWidth
      H = canvas.clientHeight
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
    }

    const draw = (now: number) => {
      const t = (now - start) / 1000
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      for (const s of stars) {
        ctx.globalAlpha = s.a
        ctx.fillStyle = '#ece9e2'
        ctx.beginPath()
        ctx.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2)
        ctx.fill()
      }
      for (const l of LANTERNS) {
        // 0 at the horizon, 1 out of the top; fade in from below and out near the top
        const p = reduce ? 0.25 + l.phase * 0.5 : (t / l.period + l.phase) % 1
        const y = H * 1.02 - p * H * 1.1
        const x = l.lane * W + Math.sin(t * 0.35 + l.phase * 9) * 6
        const a = Math.min(1, p * 6) * Math.min(1, (1 - p) * 4)
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = 0.55 * a
        ctx.drawImage(glowSprite(l.rgb, dpr), x - 44, y - 44, 88, 88)
        ctx.globalCompositeOperation = 'source-over'
        ctx.globalAlpha = a
        ctx.drawImage(bodySprite(l.rgb, true, dpr), x - 10, y - 12.5, 20, 25)
        ctx.globalAlpha = a * 0.7
        ctx.fillStyle = rgba(mix(l.rgb, WHITE, 0.6), 1)
        ctx.font = '500 10px "Hanken Grotesk", system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.fillText(l.name, x, y + 17)
      }
      ctx.globalAlpha = 1
      if (!reduce) raf = requestAnimationFrame(draw)
    }

    size()
    const ro = new ResizeObserver(() => {
      size()
      if (reduce) draw(performance.now())
    })
    ro.observe(canvas)
    document.fonts?.ready.then(() => reduce && draw(performance.now()))
    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  return <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full" />
}
