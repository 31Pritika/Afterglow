import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { sendSpark, type Creds, type PublicRoomView, type RoomView } from '../lib/api'
import { RoomHorizon } from '../components/scene/DuskScene'
import { bell, chime, twinkle } from '../lib/sound'
import { skyBus } from './bus'
import { deriveSky, diffSky, EMPTY_SKY, isEmptySky, type SkyScene } from './model'
import { SkyRenderer } from './renderer'

type Props = { view: RoomView | PublicRoomView | null; creds: Creds | null; hidden?: boolean }

const SPARK_GAP_MS = 1000

/** The shared world behind every room screen: one lantern per player, drawn from the room view. */
export default function LanternSky({ view, creds, hidden = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<SkyRenderer | null>(null)
  const sceneRef = useRef<SkyScene>(EMPTY_SKY)
  const [released, setReleased] = useState<ReadonlySet<string>>(() => new Set())
  useEffect(
    () => skyBus.on((e) => e.type === 'release' && setReleased((r) => (r.has(e.id) ? r : new Set(r).add(e.id)))),
    [],
  )
  const scene = useMemo(() => deriveSky(view, released), [view, released])

  // Mount the renderer; keep it sized and aware of reduced motion.
  useLayoutEffect(() => {
    const canvas = canvasRef.current!
    const renderer = new SkyRenderer(canvas)
    rendererRef.current = renderer
    const size = () => renderer.resize(canvas.clientWidth, canvas.clientHeight, Math.min(window.devicePixelRatio || 1, 2))
    size()
    const ro = new ResizeObserver(size)
    ro.observe(canvas)
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMotion = () => renderer.setReduced(motion.matches)
    onMotion()
    motion.addEventListener('change', onMotion)
    const off = skyBus.on((e) => renderer.handle(e))
    // Each lantern has its own note (its seat, in join order).
    const seat = (id: string) => sceneRef.current.lanterns.find((l) => l.id === id)?.order ?? 0
    const offSound = skyBus.on((e) => {
      if (e.type === 'rise') chime(seat(e.id))
      else if (e.type === 'burst') bell(seat(e.id))
      else if (e.type === 'spark') twinkle()
    })
    document.fonts?.ready.then(() => renderer.setReduced(motion.matches)) // redraw names in the real font
    return () => {
      off()
      offSound()
      ro.disconnect()
      motion.removeEventListener('change', onMotion)
      renderer.destroy()
      rendererRef.current = null
      sceneRef.current = EMPTY_SKY
    }
  }, [])

  // Each new view: update the scene, then announce what changed.
  useEffect(() => {
    const renderer = rendererRef.current
    if (!renderer || scene.kind === 'none') return
    const events = diffSky(sceneRef.current, scene)
    sceneRef.current = scene
    renderer.setScene(scene)
    for (const e of events) skyBus.emit(e)
  }, [scene])

  // Other players' sparks: animate each one once. Those already in the first view are old news.
  const shown = useRef<Set<string> | null>(null)
  const sparks = view?.kind === 'player' ? view.sparks : null
  const you = view?.kind === 'player' ? view.you.id : null
  useEffect(() => {
    if (!sparks) return
    const first = shown.current === null
    const seen = shown.current ?? new Set<string>()
    for (const s of sparks) {
      if (seen.has(s.id)) continue
      // your own sparks were drawn the moment you tapped
      if (!first && s.player_id !== you) skyBus.emit({ type: 'spark', playerId: s.player_id })
    }
    shown.current = new Set(sparks.map((s) => s.id))
  }, [sparks, you])

  // Tapping empty sky sends a spark from your lantern toward your finger.
  const code = view?.code
  const lastTap = useRef(0)
  useEffect(() => {
    if (!code || !creds || !you) return
    const onTap = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0 || !isEmptySky(e.target)) return
      const now = performance.now()
      if (now - lastTap.current < SPARK_GAP_MS) return
      lastTap.current = now
      skyBus.emit({ type: 'spark', playerId: you, to: { x: e.clientX, y: e.clientY } })
      sendSpark(code, creds).catch(() => {}) // a lost spark is only a lost spark
    }
    document.addEventListener('pointerdown', onTap)
    return () => document.removeEventListener('pointerdown', onTap)
  }, [code, creds, you])

  return (
    <>
      {/* night sky, the rooftops along its bottom, then the lanterns in front of them */}
      <div aria-hidden className={`pointer-events-none fixed inset-0 z-0 bg-night ${hidden ? 'opacity-0' : ''}`}>
        <RoomHorizon />
        <canvas ref={canvasRef} data-testid="sky" className="absolute inset-0 h-full w-full" />
      </div>
      <SkyCaption scene={scene} />
    </>
  )
}

/** The same sky, in words, for screen readers. */
function SkyCaption({ scene }: { scene: SkyScene }) {
  if (scene.kind !== 'player') return null
  const high = scene.lanterns.filter((l) => l.risen)
  const fake = scene.decoys.some((d) => d.fate === 'fake')
  return (
    <ul className="sr-only" aria-label="The lantern sky">
      {scene.lanterns.map((l) => (
        <li key={l.id} data-testid="lantern" data-player={l.id} data-risen={l.risen} data-sorted={l.sorted ?? false}>
          {l.you ? 'Your' : `${l.name}’s`} lantern, {l.risen ? 'high in the sky' : 'on the horizon'}
        </li>
      ))}
      {scene.decoys.length > 0 && (
        <li>
          {fake
            ? 'The false lantern has gone out; the true ones burn brighter.'
            : `${scene.decoys.length} small lanterns drift above, one of them false.`}
        </li>
      )}
      {high.length === scene.lanterns.length && scene.lanterns.length > 0 && <li>Every lantern has risen.</li>}
    </ul>
  )
}
