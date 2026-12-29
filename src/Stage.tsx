import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { run } from './engineClient'
import { engine } from './thumbs'
import { calm } from './pencil'
import { neutral } from './config'
import { changes, type Geo, type Mode } from './geo'
import type { Config, Photo, Reference } from './types'

export type View = 'compare' | 'original' | 'edited' | 'side'
/** z is the size against "fit"; x and y shift the picture as a fraction of its own size; seen is the part of its width on screen. */
export interface Zoom { z: number; x: number; y: number; seen: number }
export const FIT: Zoom = { z: 1, x: 0, y: 0, seen: 1 }

interface Want { id: string; config: Config; size: number; geo?: Geo; mode: Mode }
const DRAFT = 900, FULL = 1600
/** Keeps drawing the newest settings while a slider moves, at a size this computer can keep up with, then a full preview once it settles. */
export function useEdited(photo: Photo | null, config: Config, plain: boolean, geo: Geo, mode: Mode) {
  const turned = changes(geo, mode), untouched = plain && !turned, frame = photo ? photo.id + mode : '', geoKey = turned ? JSON.stringify(mode === 'crop' ? geo : { ...geo, rect: 0, aspect: 0 }) : '', latest = useRef(geo); latest.current = geo
  const [out, setOut] = useState<{ url: string; id: string } | null>(null), [was, setWas] = useState<{ url: string; key: string } | null>(null)
  const [error, setError] = useState('')
  const job = useRef({ live: '', running: false, draft: DRAFT, want: null as null | Want })
  const ask = useCallback(async (want: Want) => {
    const j = job.current
    j.want = want
    if (j.running) return
    j.running = engine.drawing = true
    while (j.want) {
      const w: Want = j.want, t = performance.now()
      j.want = null
      try {
        const url = URL.createObjectURL(await run<Blob>('render', { config: w.config, size: w.size, geo: w.geo, mode: w.mode }))
        if (w.size === j.draft) { const to = Math.round(Math.min(DRAFT, Math.max(420, j.draft * Math.sqrt(110 / Math.max(20, performance.now() - t))))); if (Math.abs(to - j.draft) > 0.12 * j.draft || to === DRAFT) j.draft = to }
        const im = new Image()
        im.src = url
        await im.decode().catch(() => {})
        if (j.live !== w.id) { URL.revokeObjectURL(url); continue }
        setOut({ url, id: w.id })
        setError('')
      } catch (e) { if (j.live === w.id) setError((e as Error).message) }
    }
    j.running = engine.drawing = false
  }, [])
  useEffect(() => {
    const j = job.current
    if (!photo || untouched) { j.live = ''; j.want = null; setError(''); setOut(null); return }
    j.live = frame
    const w = { id: frame, config, geo: turned ? latest.current : undefined, mode }
    ask({ ...w, size: j.draft })
    const settle = setTimeout(() => ask({ ...w, size: FULL }), 280)
    return () => clearTimeout(settle)
  }, [photo, config, untouched, geoKey, frame, ask])
  useEffect(() => () => { if (out) URL.revokeObjectURL(out.url) }, [out])
  // The photo before the edit, in the same frame.
  const wasKey = photo && turned ? photo.url + mode + geoKey : ''
  useEffect(() => {
    if (!wasKey) return setWas(null)
    let gone = false
    const t = setTimeout(async () => { try { const b = await run<Blob>('render', { config: neutral(), size: FULL, geo: latest.current, mode }); if (!gone) setWas({ url: URL.createObjectURL(b), key: wasKey }) } catch { /* the edited picture says what is wrong */ } }, 420)
    return () => { gone = true; clearTimeout(t) }
  }, [wasKey])
  useEffect(() => () => { if (was) URL.revokeObjectURL(was.url) }, [was])
  const file = photo?.url ?? '', original = turned && was?.key === wasKey ? was.url : file
  return { edited: !untouched && out && out.id === frame ? out.url : original, original, error }
}

/** The edited photo. When another look is chosen, the new one sweeps across the one before. */
function Sweep({ src, look, photo }: { src: string; look: string; photo: string }) {
  const img = useRef<HTMLImageElement>(null), old = useRef<HTMLCanvasElement>(null), has = useRef({ look: '', photo: '' })
  const loaded = () => {
    const i = img.current!, c = old.current!, was = has.current, x = c.getContext('2d')!
    const keep = () => { c.getAnimations().forEach((a) => a.cancel()); c.style.visibility = 'hidden'; if (!i.isConnected || !i.naturalWidth) return; c.width = Math.min(1100, i.naturalWidth); c.height = Math.round((c.width * i.naturalHeight) / i.naturalWidth); x.drawImage(i, 0, 0, c.width, c.height) }
    has.current = { look, photo }
    if (was.photo === photo && was.look !== look && !calm()) { c.style.visibility = 'visible'; c.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 0 100%)' }], { duration: 620, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' }).finished.then(keep, () => {}) } else if (!c.getAnimations().length) keep()
  }
  return <><img ref={img} src={src} alt="Edited" className="size-full object-contain" draggable={false} onLoad={loaded} /><canvas ref={old} width={1} height={1} className="pointer-events-none invisible absolute inset-0 size-full" aria-hidden /></>
}

export const Tag = ({ children, right }: { children: ReactNode; right?: boolean }) => <span className={`narrow pointer-events-none absolute top-3 z-10 rounded-full bg-[#131313]/85 px-3 py-1 font-medium text-white ${right ? 'right-3' : 'left-3'}`}>{children}</span>

/** The picture box has the exact size and place of the photo on screen, also when zoomed, so pointer positions inside it stay true. */
export const Frame = ({ src, label, ratio, zoom, children, tags }: { src?: string; label: string; ratio: number; zoom: Zoom; children?: ReactNode; tags?: ReactNode }) => (
  <div data-frame className="relative size-full overflow-hidden" style={{ containerType: 'size' }}>
    <div data-box className="absolute top-1/2 left-1/2 overflow-hidden" style={{ width: `calc(min(100cqw, 100cqh * ${ratio}) * ${zoom.z})`, aspectRatio: ratio, transform: `translate(${(zoom.x - 0.5) * 100}%, ${(zoom.y - 0.5) * 100}%)` } as CSSProperties}>
      {children ?? <img src={src} alt={label} className="size-full object-contain" draggable={false} />}
      {zoom.z === 1 && (tags ?? <Tag>{label}</Tag>)}
    </div>
    {zoom.z !== 1 && (tags ?? <Tag>{label}</Tag>)}
  </div>
)

export function Compare({ before, after, at, zoom, onMove, children }: { children?: ReactNode; before?: string; after?: string; at: number; zoom: Zoom; onMove: (v: number) => void }) {
  const box = useRef<HTMLDivElement>(null), drag = useRef(false)
  const lo = 0.5 - zoom.x - zoom.seen / 2, p = Math.min(lo + zoom.seen * 0.985, Math.max(lo + zoom.seen * 0.015, zoom.z === 1 ? at : lo + at * zoom.seen))
  const go = (e: PointerEvent) => { const b = box.current!.getBoundingClientRect(), v = (e.clientX - b.left) / b.width; onMove(Math.min(1, Math.max(0, zoom.z === 1 ? v : (v - lo) / zoom.seen))) }
  const key = (e: KeyboardEvent) => { const d = { ArrowLeft: -0.02, ArrowRight: 0.02, Home: -1, End: 1 }[e.key]; if (d) { e.preventDefault(); onMove(Math.min(1, Math.max(0, at + d))) } }
  return (
    <div ref={box} className={`absolute inset-0 touch-none select-none ${zoom.z === 1 ? 'cursor-ew-resize' : ''}`}
      onPointerDown={(e) => { if (e.button || (zoom.z !== 1 && !(e.target as HTMLElement).closest('[data-divider]'))) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = true; go(e) }}
      onPointerMove={(e) => drag.current && go(e)} onPointerUp={() => (drag.current = false)} onPointerCancel={() => (drag.current = false)}>
      {children ?? <><img src={before} alt="Before" className="absolute inset-0 size-full" draggable={false} />
      <img src={after} alt="After" className="absolute inset-0 size-full" style={{ clipPath: `inset(0 0 0 ${p * 100}%)` }} draggable={false} /></>}
      <div data-divider role="slider" tabIndex={0} aria-label="Before and after divider" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at * 100)} onKeyDown={key} className="absolute inset-y-0 z-10 w-7 -translate-x-1/2 cursor-ew-resize focus-visible:outline-offset-[-4px]" style={{ left: `${p * 100}%` }}>
        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white" />
        <span className="absolute top-1/2 left-1/2 h-10 w-5 -translate-1/2 rounded-[9px] bg-white" />
      </div>
    </div>
  )
}

export default function Stage({ photo, reference, referenceSrc, view, original, edited, layer, zoom, onZoom, hand, toast, look }: { look: string; photo: Photo; reference: Reference | null; referenceSrc: string; view: View; original: string; edited: string; layer?: ReactNode; zoom: Zoom; onZoom: (z: Zoom) => void; hand: boolean; toast: { n: number; text: string } | null }) {
  const ratio = photo.width / photo.height
  const [refRatio, setRefRatio] = useState(1.5), [split, setSplit] = useState(0.5)
  const root = useRef<HTMLDivElement>(null), pan = useRef<{ x: number; y: number; from: Zoom; w: number; h: number } | null>(null)
  const touches = useRef(new Map<number, [number, number]>()), pinch = useRef<{ gap: number; from: Zoom } | null>(null)
  useEffect(() => { if (!referenceSrc) return; const i = new Image(); i.onload = () => setRefRatio(i.naturalWidth / i.naturalHeight); i.src = referenceSrc }, [referenceSrc])

  const frameAt = (t: EventTarget | null) => ((t as HTMLElement | null)?.closest?.('[data-frame]') ?? root.current!.querySelector('[data-frame]')) as HTMLElement
  /** Applies a zoom and keeps the picture from sliding out of the frame. */
  const apply = (f: HTMLElement, z: number, x: number, y: number) => {
    z = Math.min(8, Math.max(1, z))
    if (z < 1.02) return onZoom(FIT)
    const F = f.getBoundingClientRect(), fit = Math.min(F.width, F.height * ratio), sx = F.width / (fit * z), sy = F.height / ((fit / ratio) * z)
    const lim = (v: number, s: number) => { const m = Math.max(0, (1 - s) / 2); return Math.min(m, Math.max(-m, v)) }
    onZoom({ z, x: lim(x, sx), y: lim(y, sy), seen: Math.min(1, sx) })
  }
  const zoomAt = (f: HTMLElement, z: number, cx: number, cy: number, from: Zoom) => {
    z = Math.min(8, Math.max(1, z))
    const F = f.getBoundingClientRect(), fit = Math.min(F.width, F.height * ratio), px = cx - F.left - F.width / 2, py = cy - F.top - F.height / 2
    const move = (p: number, pos: number, side: number) => (p - ((p - pos * side * from.z) * z) / from.z) / (side * z)
    apply(f, z, move(px, from.x, fit), move(py, from.y, fit / ratio))
  }
  const api = useRef({ zoomAt, apply, zoom })
  api.current = { zoomAt, apply, zoom }
  useEffect(() => {
    const el = root.current!
    const wheel = (e: WheelEvent) => { e.preventDefault(); const a = api.current; a.zoomAt(frameAt(e.target), a.zoom.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX, e.clientY, a.zoom) }
    const step = (e: Event) => { const a = api.current; a.apply(frameAt(null), a.zoom.z * (e as CustomEvent<number>).detail, a.zoom.x, a.zoom.y) }
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('zoomby', step)
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('zoomby', step) }
  }, [])

  const down = (e: PointerEvent) => {
    if (zoom.z === 1 || !(e.button === 1 || hand || (e.button === 0 && !layer))) return
    const b = frameAt(e.target).querySelector('[data-box]')!.getBoundingClientRect()
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    pan.current = { x: e.clientX, y: e.clientY, from: zoom, w: b.width, h: b.height }
  }
  const gap = () => { const [a, b] = [...touches.current.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 } }
  const track = {
    onPointerDownCapture: (e: PointerEvent) => { if (e.pointerType !== 'touch' || layer) return; touches.current.set(e.pointerId, [e.clientX, e.clientY]); if (touches.current.size === 2) { pinch.current = { gap: gap().d, from: zoom }; pan.current = null } },
    onPointerMoveCapture: (e: PointerEvent) => { if (!touches.current.has(e.pointerId)) return; touches.current.set(e.pointerId, [e.clientX, e.clientY]); if (pinch.current && touches.current.size === 2) { e.stopPropagation(); const g = gap(); zoomAt(frameAt(null), (pinch.current.from.z * g.d) / pinch.current.gap, g.x, g.y, pinch.current.from) } },
    onPointerUpCapture: (e: PointerEvent) => { touches.current.delete(e.pointerId); if (touches.current.size < 2) pinch.current = null },
    onPointerCancelCapture: (e: PointerEvent) => { touches.current.delete(e.pointerId); pinch.current = null },
  }

  let body: ReactNode
  if (layer) body = <Frame label="Edited" ratio={ratio} zoom={zoom} tags={<></>}><img src={edited} alt="Edited" className="size-full" draggable={false} />{layer}</Frame>
  else if (view === 'side') {
    const wide = ratio > 1.15
    body = (
      <div className={`grid size-full gap-3 ${reference ? (wide ? 'grid-cols-2 grid-rows-2 min-[106.25rem]:grid-cols-3 min-[106.25rem]:grid-rows-1' : 'grid-cols-3') : wide ? 'grid-rows-2 min-[106.25rem]:grid-cols-2 min-[106.25rem]:grid-rows-1' : 'grid-cols-2'}`}>
        <Frame src={original} label="Original" ratio={ratio} zoom={zoom} />
        {reference && <Frame src={referenceSrc} label="Reference" ratio={refRatio} zoom={FIT} />}
        <div className={reference && wide ? 'col-span-2 min-[106.25rem]:col-span-1' : ''}><Frame src={edited} label="Edited" ratio={ratio} zoom={zoom} /></div>
      </div>
    )
  } else if (view === 'compare') body = <Frame label="Before and after" ratio={ratio} zoom={zoom} tags={<><Tag>Before</Tag><Tag right>After</Tag></>}><Compare before={original} after={edited} at={split} zoom={zoom} onMove={setSplit} /></Frame>
  else if (view === 'original') body = <Frame src={original} label="Original" ratio={ratio} zoom={zoom} />
  else body = <Frame label="Edited" ratio={ratio} zoom={zoom} tags={<></>}><Sweep src={edited} look={look} photo={photo.id} /></Frame>

  return (
    <div ref={root} id="stage" className={`relative size-full touch-none ${zoom.z > 1 && (!layer || hand) ? (pan.current ? 'cursor-grabbing' : 'cursor-grab') : ''}`} {...track}
      onPointerDown={down} onPointerMove={(e) => { const p = pan.current; if (p) apply(frameAt(null), p.from.z, p.from.x + (e.clientX - p.x) / p.w, p.from.y + (e.clientY - p.y) / p.h) }}
      onPointerUp={() => (pan.current = null)} onPointerCancel={() => (pan.current = null)}
      onDoubleClick={(e) => { if (layer && !hand) return; if (zoom.z > 1) onZoom(FIT); else zoomAt(frameAt(e.target), 2.5, e.clientX, e.clientY, zoom) }}>
      {body}
      {hand && layer && <div className="absolute inset-0 z-20" />}
      {toast && <p key={toast.n} role="status" className="toast pointer-events-none absolute top-5 left-1/2 z-20 max-w-[94%] -translate-x-1/2 truncate rounded-full bg-[#131313]/90 px-4 py-2 font-medium whitespace-nowrap text-white">{toast.text}</p>}
    </div>
  )
}
export const zoomBy = (f: number) => document.getElementById('stage')?.dispatchEvent(new CustomEvent('zoomby', { detail: f }))
