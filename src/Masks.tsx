import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Slider } from './Adjust'
import { MASK_CONTROLS, MASK_TYPES, newMask } from './config'
import { run } from './engineClient'
import type { Mask, MaskKey, Point } from './types'

export interface Brush { on: boolean; size: number; feather: number; erase: boolean }
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const hint = (m: Mask, painting: boolean) => painting ? 'Paint on the photo. Hold Alt to erase.' : m.type === 'linear' ? 'Drag on the photo from full effect to no effect. Drag the dots to adjust.' : m.type === 'radial' ? 'Drag on the photo to draw an oval, or drag the dots to adjust.' : m.type === 'colour' ? 'Click a colour on the photo.' : ''

export function MaskPanel({ masks, selected, show, brush, onShow, onBrush, onSelect, onChange }: { masks: Mask[]; selected: string | null; show: boolean; brush: Brush; onShow: (v: boolean) => void; onBrush: (b: Brush) => void; onSelect: (id: string | null) => void; onChange: (m: Mask[]) => void }) {
  const m = masks.find((x) => x.id === selected) ?? null
  const set = (v: Partial<Mask>) => m && onChange(masks.map((x) => (x.id === m.id ? { ...x, ...v } : x)))
  const add = (type: Mask['type']) => { const k = newMask(type, masks.filter((x) => x.type === type).length + 1); onChange([...masks, k]); onSelect(k.id); onShow(true); onBrush({ ...brush, on: false, erase: false }) }
  const painting = !!m && (m.type === 'brush' || brush.on)
  return (
    <div>
      <h3 className="font-semibold">Add a mask</h3>
      <div className="mt-2 flex flex-wrap gap-2">{MASK_TYPES.map(([t, n, d]) => <button key={t} className="btn" title={d} disabled={masks.length >= 10} onClick={() => add(t)}>{n}</button>)}</div>
      {!masks.length && <p className="mt-4 text-dim">A mask limits an edit to one part of the photo, such as darkening only the sky or lifting a face.</p>}
      {masks.length > 0 && <ul className="mt-4 space-y-1">
        {masks.map((x) => (
          <li key={x.id} className={`flex items-center gap-2 rounded-md px-2 ${x.id === selected ? 'bg-raised' : ''}`}>
            <input type="checkbox" className="accent-powder" checked={x.on} aria-label={`Use ${x.name}`} title="Turn this mask on or off" onChange={() => onChange(masks.map((y) => (y.id === x.id ? { ...y, on: !y.on } : y)))} />
            <button className="flex-1 truncate py-2 text-left" aria-pressed={x.id === selected} onClick={() => { onSelect(x.id); onBrush({ ...brush, on: false, erase: false }) }}>{x.name}</button>
            <button className="text-dim hover:text-ink" aria-label={`Delete ${x.name}`} onClick={() => { onChange(masks.filter((y) => y.id !== x.id)); if (x.id === selected) onSelect(null) }}>Delete</button>
          </li>
        ))}
      </ul>}
      {m && <div className="mt-4 border-t border-line pt-4">
        {hint(m, painting) && <p className="mb-3">{hint(m, painting)}</p>}
        <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1">
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={show} onChange={(e) => onShow(e.target.checked)} />Show mask in red</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={m.invert} onChange={(e) => set({ invert: e.target.checked })} />Invert</label>
        </div>
        {m.type !== 'brush' && <button className={brush.on ? 'btn-main mb-3' : 'btn mb-3'} aria-pressed={brush.on} onClick={() => onBrush({ ...brush, on: !brush.on, erase: false })}>{brush.on ? 'Done with brush' : 'Refine with brush'}</button>}
        {painting && <div className="mb-3">
          <div className="mb-1 flex flex-wrap gap-2">
            <button className={brush.erase ? 'btn' : 'btn-main'} aria-pressed={!brush.erase} onClick={() => onBrush({ ...brush, erase: false })}>Paint</button>
            <button className={brush.erase ? 'btn-main' : 'btn'} aria-pressed={brush.erase} onClick={() => onBrush({ ...brush, erase: true })}>Erase</button>
            <button className="btn" disabled={!m.strokes.length} onClick={() => set({ strokes: m.strokes.slice(0, -1) })}>Undo stroke</button>
          </div>
          <Slider label="Brush size" min={1} max={40} reset={6} value={Math.round(brush.size * 100)} onChange={(v) => onBrush({ ...brush, size: v / 100 })} />
          <Slider label="Brush softness" min={0} max={100} reset={60} value={brush.feather} onChange={(v) => onBrush({ ...brush, feather: v })} />
        </div>}
        {(m.type === 'radial' || m.type === 'brightness' || m.type === 'colour') && <Slider label="Soft edge" min={0} max={100} reset={50} value={m.feather} onChange={(v) => set({ feather: v })} />}
        {m.type === 'colour' && <Slider label="Colour spread" min={5} max={120} reset={30} value={m.width} onChange={(v) => set({ width: v })} />}
        <Slider label="From dark" min={0} max={100} value={m.range[0]} onChange={(v) => set({ range: [Math.min(v, m.range[1] - 1), m.range[1]] })} />
        <Slider label="To bright" min={0} max={100} reset={100} value={m.range[1]} onChange={(v) => set({ range: [m.range[0], Math.max(v, m.range[0] + 1)] })} />
        <h3 className="mt-5 mb-1 font-semibold">Edit inside the mask</h3>
        {MASK_CONTROLS.map(({ key, ...c }) => <Slider key={key} {...c} value={m.adjust[key] ?? 0} onChange={(v) => { onShow(false); set({ adjust: { ...m.adjust, [key]: v } as Record<MaskKey, number> }) }} />)}
      </div>}
    </div>
  )
}

/** Drawn over the photo: the red overlay, the handles, and everything the pointer does. */
export function MaskLayer({ mask: m, ratio, show, brush, onChange, onDraw }: { mask: Mask; ratio: number; show: boolean; brush: Brush; onChange: (m: Mask) => void; onDraw: () => void }) {
  const box = useRef<HTMLDivElement>(null), over = useRef<HTMLCanvasElement>(null), wet = useRef<HTMLCanvasElement>(null)
  const drag = useRef<string | null>(null), stroke = useRef<Point[]>([]), erase = useRef(false)
  const [cursor, setCursor] = useState<Point | null>(null), [note, setNote] = useState('')
  const painting = m.type === 'brush' || brush.on, shape = JSON.stringify({ ...m, adjust: 0, name: 0, on: 0 })
  const W = ratio >= 1 ? 1 : ratio, H = ratio >= 1 ? 1 / ratio : 1 // frame size in long edges

  useEffect(() => {
    let stale = false
    const c = over.current!
    if (!show) { c.width = 1; return }
    const t = setTimeout(async () => {
      const b = await run<ImageBitmap>('mask', { mask: m }).catch(() => null)
      if (stale || !b) return
      c.width = b.width; c.height = b.height
      c.getContext('2d')!.drawImage(b, 0, 0)
      if (!drag.current) wet.current!.width = 1
    }, 25)
    return () => { stale = true; clearTimeout(t) }
  }, [shape, show])

  const at = (e: PointerEvent): Point => { const b = box.current!.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height] }
  const near = (p: Point, q: Point) => { const b = box.current!.getBoundingClientRect(); return Math.hypot((p[0] - q[0]) * b.width, (p[1] - q[1]) * b.height) < 16 }
  const wetLine = () => {
    const c = wet.current!, b = box.current!.getBoundingClientRect(), p = stroke.current
    if (c.width !== Math.round(b.width)) { c.width = Math.round(b.width); c.height = Math.round(b.height) }
    const x = c.getContext('2d')!
    x.clearRect(0, 0, c.width, c.height)
    x.strokeStyle = erase.current ? '#fff' : 'rgb(255,70,60)'; x.lineWidth = 2 * brush.size * Math.max(b.width, b.height) * (1 - brush.feather / 220); x.lineCap = x.lineJoin = 'round'
    x.beginPath(); x.moveTo(p[0][0] * c.width, p[0][1] * c.height); p.forEach((q) => x.lineTo(q[0] * c.width, q[1] * c.height)); if (p.length === 1) x.lineTo(p[0][0] * c.width + 0.1, p[0][1] * c.height); x.stroke()
  }
  const down = async (e: PointerEvent) => {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = at(e)
    onDraw()
    if (painting) { drag.current = 'paint'; erase.current = brush.erase || e.altKey; stroke.current = [p]; wetLine(); return }
    if (m.type === 'colour') { const c = await run<{ hue: number; grey: boolean }>('pick', { x: clamp(p[0]), y: clamp(p[1]) }); setNote(c.grey ? 'That spot is almost grey. Click a more colourful one, or use a brightness range.' : ''); if (!c.grey) onChange({ ...m, hue: c.hue, picked: true }); return }
    if (m.type === 'linear') {
      const mid: Point = [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2]
      drag.current = near(p, m.a) ? 'a' : near(p, m.b) ? 'b' : near(p, mid) ? 'move' : 'b'
      if (drag.current === 'b' && !near(p, m.b)) onChange({ ...m, a: p, b: p })
    }
    if (m.type === 'radial') {
      drag.current = near(p, m.a) ? 'move' : near(p, [m.a[0] + m.b[0], m.a[1]]) ? 'x' : near(p, [m.a[0], m.a[1] + m.b[1]]) ? 'y' : 'new'
      if (drag.current === 'new') onChange({ ...m, a: p, b: [0.01, 0.01] })
    }
  }
  const move = (e: PointerEvent) => {
    const p = at(e), k = drag.current
    if (painting) setCursor(p)
    if (!k) return
    if (k === 'paint') { const l = stroke.current[stroke.current.length - 1]; if (Math.hypot((p[0] - l[0]) * W, (p[1] - l[1]) * H) > brush.size * 0.12) { stroke.current.push([Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4]); wetLine() } return }
    if (m.type === 'linear') {
      if (k === 'move') { const dx = p[0] - (m.a[0] + m.b[0]) / 2, dy = p[1] - (m.a[1] + m.b[1]) / 2; onChange({ ...m, a: [m.a[0] + dx, m.a[1] + dy], b: [m.b[0] + dx, m.b[1] + dy] }) } else onChange({ ...m, [k]: p })
    } else if (k === 'move') onChange({ ...m, a: p })
    else onChange({ ...m, b: [k === 'y' ? m.b[0] : Math.max(0.01, Math.abs(p[0] - m.a[0])), k === 'x' ? m.b[1] : Math.max(0.01, Math.abs(p[1] - m.a[1]))] })
  }
  const up = () => {
    if (drag.current === 'paint') onChange({ ...m, strokes: [...m.strokes, { size: brush.size, feather: brush.feather, erase: erase.current, points: stroke.current }] })
    drag.current = null
  }
  const dot = (p: Point, key: string) => <span key={key} className="pointer-events-none absolute size-3.5 -translate-1/2 rounded-full border-2 border-white bg-black/50" style={{ left: `${p[0] * 100}%`, top: `${p[1] * 100}%` }} />
  return (
    <div ref={box} data-mask-layer className={`absolute inset-0 touch-none overflow-hidden ${painting ? 'cursor-none' : m.type === 'brightness' ? '' : 'cursor-crosshair'}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setCursor(null)}>
      <canvas ref={over} width={1} height={1} className="pointer-events-none absolute inset-0 size-full" />
      <canvas ref={wet} width={1} height={1} className="pointer-events-none absolute inset-0 size-full opacity-60" />
      {!painting && m.type === 'linear' && <><svg className="pointer-events-none absolute inset-0 size-full" aria-hidden><line x1={`${m.a[0] * 100}%`} y1={`${m.a[1] * 100}%`} x2={`${m.b[0] * 100}%`} y2={`${m.b[1] * 100}%`} stroke="#fff" /></svg>{dot(m.a, 'a')}{dot([(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2], 'm')}{dot(m.b, 'b')}</>}
      {!painting && m.type === 'radial' && <><svg className="pointer-events-none absolute inset-0 size-full" aria-hidden><ellipse cx={`${m.a[0] * 100}%`} cy={`${m.a[1] * 100}%`} rx={`${m.b[0] * 100}%`} ry={`${m.b[1] * 100}%`} fill="none" stroke="#fff" /></svg>{dot(m.a, 'c')}{dot([m.a[0] + m.b[0], m.a[1]], 'x')}{dot([m.a[0], m.a[1] + m.b[1]], 'y')}</>}
      {painting && cursor && <span className="pointer-events-none absolute -translate-1/2 rounded-full border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.5)]" style={{ left: `${cursor[0] * 100}%`, top: `${cursor[1] * 100}%`, width: `${((2 * brush.size) / W) * 100}%`, aspectRatio: 1 }} />}
      {note && <p role="status" className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-1 text-white">{note}</p>}
    </div>
  )
}
