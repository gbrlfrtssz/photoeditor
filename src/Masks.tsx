import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Slider } from './Adjust'
import { isLoaded } from './ai/net'
import { look, select, simplify, type Prompt } from './ai/select'
import { MASK_CONTROLS, MASK_TYPES, newMask } from './config'
import { run } from './engineClient'
import type { Mask, MaskKey, Point, Stroke } from './types'

/** `snap` selects whole things from a stroke; `edit` shows the points of the outline; `take` makes a click on a thing remove it. */
export interface Brush { on: boolean; size: number; feather: number; erase: boolean; snap: boolean; edit: boolean; take: boolean }
const MAX = 16
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const outlined = (m: Mask) => m.strokes.some((s) => s.area && !s.erase)
const hint = (m: Mask, painting: boolean, b: Brush) => b.edit ? 'Drag a point to move it, or the line to add one. Drag inside to move everything. Hold Shift to pull the points around it along, Alt and click to remove one.'
  : painting ? (b.snap ? 'Paint roughly over a thing and all of it is selected. Hold Alt to remove a thing.' : 'Paint on the photo. Hold Alt to erase.')
  : m.type === 'object' ? 'Click a thing to select it, or drag a box around it. Click more things to add them. Hold Alt to remove one.'
  : m.type === 'shape' ? 'Draw around an area. Draw again to add another, or hold Alt to cut one out.'
  : m.type === 'linear' ? 'Drag on the photo from full effect to no effect. Drag the dots to adjust.' : m.type === 'radial' ? 'Drag on the photo to draw an oval. Drag the dots to resize it; the one on its side also turns it.' : m.type === 'colour' ? 'Click a colour on the photo.' : ''

export function MaskPanel({ masks, selected, show, brush, onShow, onBrush, onSelect, onChange }: { masks: Mask[]; selected: string | null; show: boolean; brush: Brush; onShow: (v: boolean) => void; onBrush: (b: Brush) => void; onSelect: (id: string | null) => void; onChange: (m: Mask[]) => void }) {
  const m = masks.find((x) => x.id === selected) ?? null, at = m ? masks.indexOf(m) : -1
  const [naming, setNaming] = useState(''), [held, setHeld] = useState(''), [over, setOver] = useState('')
  const set = (v: Partial<Mask>) => m && onChange(masks.map((x) => (x.id === m.id ? { ...x, ...v } : x)))
  const calm = { ...brush, on: false, erase: false, edit: false, take: false }
  const choose = (id: string) => { onSelect(id); onBrush(calm) }
  const put = (k: Mask, where: number) => { onChange([...masks.slice(0, where), k, ...masks.slice(where)]); choose(k.id); onShow(true) }
  const add = (type: Mask['type']) => put(newMask(type, masks.filter((x) => x.type === type).length + 1), masks.length)
  const move = (id: string, to: number) => { const x = masks.find((k) => k.id === id)!, rest = masks.filter((k) => k !== x); rest.splice(clamp(to, 0, rest.length), 0, x); onChange(rest) }
  const painting = !!m && !brush.edit && (m.type === 'brush' || brush.on), last = m?.strokes[m.strokes.length - 1]
  const edit = () => {
    if (!brush.edit && m) set({ strokes: m.strokes.map((s) => (s.area ? { ...s, levels: undefined, area: s.area.map((p) => { let q = p; for (let e = 0.0015; q.length > 60; e *= 1.4) q = simplify(p, 1.5, e); return q }) } : s)) })
    onBrush({ ...calm, edit: !brush.edit })
  }
  const step = (d: number) => last?.levels && set({ strokes: [...m!.strokes.slice(0, -1), { ...last, level: last.level! + d, area: last.levels[last.level! + d] }] })
  return (
    <div>
      <h3 className="font-semibold">Add a mask</h3>
      <div className="mt-2 flex flex-wrap gap-2">{MASK_TYPES.map(([t, n, d]) => <button key={t} className="btn" title={d} disabled={masks.length >= MAX} onClick={() => add(t)}>{n}</button>)}</div>
      {!masks.length && <p className="mt-4 text-dim">A mask limits an edit to one part of the photo, such as darkening only the sky or lifting a face. Masks stack like layers.</p>}
      {masks.length > 0 && <>
        <h3 className="mt-5 mb-1 font-semibold">Layers</h3>
        <ul aria-label="Layers, top first" className="space-y-0.5">
          {[...masks].reverse().map((x) => {
            const i = masks.indexOf(x)
            return (
              <li key={x.id} draggable={naming !== x.id} onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-layer', x.id); setHeld(x.id) }} onDragEnd={() => { setHeld(''); setOver('') }}
                onDragOver={(e) => { if (held) { e.preventDefault(); e.stopPropagation(); setOver(x.id) } }} onDrop={(e) => { if (held) { e.preventDefault(); e.stopPropagation(); move(held, i); setHeld(''); setOver('') } }}
                className={`flex items-center gap-2 rounded-md px-2 ${x.id === selected ? 'bg-raised' : ''} ${held === x.id ? 'opacity-40' : ''} ${over === x.id && held !== x.id ? 'outline outline-powder' : ''}`}>
                <input type="checkbox" className="accent-powder" checked={x.on} aria-label={`Use ${x.name}`} title="Show or hide this layer" onChange={() => onChange(masks.map((y) => (y.id === x.id ? { ...y, on: !y.on } : y)))} />
                {naming === x.id ? <input autoFocus className="field my-1 min-w-0 flex-1 !py-1" aria-label="Layer name" defaultValue={x.name} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = x.name; e.currentTarget.blur() } }} onBlur={(e) => { const name = e.target.value.trim() || x.name; setNaming(''); onChange(masks.map((y) => (y.id === x.id ? { ...y, name } : y))) }} />
                  : <button className={`min-w-0 flex-1 truncate py-2 text-left ${x.on ? '' : 'text-dim'}`} aria-pressed={x.id === selected} title="Drag to reorder. Double-click to rename." onClick={() => choose(x.id)} onDoubleClick={() => setNaming(x.id)}>{x.name}</button>}
                {x.id === selected && <><button className="px-1 text-dim enabled:hover:text-ink disabled:opacity-30" aria-label={`Move ${x.name} up`} title="Move up" disabled={i === masks.length - 1} onClick={() => move(x.id, i + 1)}>▲</button><button className="px-1 text-dim enabled:hover:text-ink disabled:opacity-30" aria-label={`Move ${x.name} down`} title="Move down" disabled={!i} onClick={() => move(x.id, i - 1)}>▼</button></>}
                <button className="text-dim hover:text-ink" aria-label={`Delete ${x.name}`} onClick={() => { onChange(masks.filter((y) => y.id !== x.id)); if (x.id === selected) onSelect(null) }}>Delete</button>
              </li>
            )
          })}
          <li className="px-2 py-1.5 pl-8 text-dim">Whole photo</li>
        </ul>
      </>}
      {m && <div className="mt-4 border-t border-line pt-4">
        {hint(m, painting, brush) && <p className="mb-3">{hint(m, painting, brush)}</p>}
        <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1">
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={show} onChange={(e) => onShow(e.target.checked)} />Show mask in red</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={m.invert} onChange={(e) => set({ invert: e.target.checked })} />Invert</label>
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          {m.type === 'object' && !brush.edit && !brush.on && <button className={brush.take ? 'btn-main' : 'btn'} aria-pressed={brush.take} onClick={() => onBrush({ ...brush, take: !brush.take })}>Remove things</button>}
          {last?.levels && last.levels.length > 1 && !brush.edit && <><button className="btn" disabled={!last.level} onClick={() => step(-1)}>Smaller part</button><button className="btn" disabled={last.level === last.levels.length - 1} onClick={() => step(1)}>Larger part</button></>}
          {outlined(m) && <button className={brush.edit ? 'btn-main' : 'btn'} aria-pressed={brush.edit} onClick={edit}>{brush.edit ? 'Done with points' : 'Edit points'}</button>}
          {m.type !== 'brush' && !brush.edit && <button className={brush.on ? 'btn-main' : 'btn'} aria-pressed={brush.on} onClick={() => onBrush({ ...calm, on: !brush.on })}>{brush.on ? 'Done with brush' : 'Refine with brush'}</button>}
          {m.strokes.length > 0 && !brush.edit && <button className="btn" onClick={() => set({ strokes: m.strokes.slice(0, -1) })}>Undo stroke</button>}
        </div>
        {painting && <div className="mb-3">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <button className={brush.erase ? 'btn' : 'btn-main'} aria-pressed={!brush.erase} onClick={() => onBrush({ ...brush, erase: false })}>Paint</button>
            <button className={brush.erase ? 'btn-main' : 'btn'} aria-pressed={brush.erase} onClick={() => onBrush({ ...brush, erase: true })}>Erase</button>
            <label className="ml-1 flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={brush.snap} onChange={(e) => onBrush({ ...brush, snap: e.target.checked })} />Select whole objects</label>
          </div>
          <Slider label="Brush size" min={1} max={40} reset={6} value={Math.round(brush.size * 100)} onChange={(v) => onBrush({ ...brush, size: v / 100 })} />
          {!brush.snap && !brush.erase && <Slider label="Brush softness" min={0} max={100} reset={60} value={brush.feather} onChange={(v) => onBrush({ ...brush, feather: v })} />}
        </div>}
        {outlined(m) && <Slider label="Grow or shrink" min={-100} max={100} value={m.grow ?? 0} onChange={(v) => set({ grow: v })} />}
        {(m.type === 'object' || m.type === 'shape' || m.type === 'radial' || m.type === 'brightness' || m.type === 'colour') && <Slider label="Soft edge" min={0} max={100} reset={m.type === 'object' || m.type === 'shape' ? 4 : 50} value={m.feather} onChange={(v) => set({ feather: v })} />}
        {m.type === 'colour' && <Slider label="Colour spread" min={5} max={120} reset={30} value={m.width} onChange={(v) => set({ width: v })} />}
        <Slider label="From dark" min={0} max={100} value={m.range[0]} onChange={(v) => set({ range: [Math.min(v, m.range[1] - 1), m.range[1]] })} />
        <Slider label="To bright" min={0} max={100} reset={100} value={m.range[1]} onChange={(v) => set({ range: [m.range[0], Math.max(v, m.range[0] + 1)] })} />
        <h3 className="mt-5 mb-1 font-semibold">Layer</h3>
        <Slider label="Strength" min={0} max={100} reset={100} value={m.amount ?? 100} onChange={(v) => set({ amount: v })} />
        <label className="mt-1 flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={!!m.cover} onChange={(e) => set({ cover: e.target.checked })} />Cover the layers below</label>
        <p className="mt-1 text-dim">{m.cover ? 'Where this mask is, edits from lower layers do not show.' : 'Where this mask is, its edit adds to the lower layers.'}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button className="btn" disabled={masks.length >= MAX} onClick={() => put({ ...structuredClone(m), id: crypto.randomUUID(), name: `Around ${m.name}`, invert: !m.invert, adjust: {}, amount: 100 }, at)} title="Adds a layer underneath that selects everything except this mask">Add the background</button>
          <button className="btn" disabled={masks.length >= MAX} onClick={() => put({ ...structuredClone(m), id: crypto.randomUUID(), name: `${m.name} copy` }, at + 1)}>Duplicate</button>
        </div>
        <h3 className="mt-5 mb-1 font-semibold">Edit inside the mask</h3>
        {MASK_CONTROLS.map(({ key, ...c }) => <Slider key={key} {...c} value={m.adjust[key] ?? 0} onChange={(v) => { onShow(false); set({ adjust: { ...m.adjust, [key]: v } as Record<MaskKey, number> }) }} />)}
      </div>}
    </div>
  )
}

const round = (p: Point): Point => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4]
/** Drawn over the photo: the red overlay, the handles, and everything the pointer does. */
export function MaskLayer({ mask: m, ratio, show, brush, photo, onChange, onDraw }: { mask: Mask; ratio: number; show: boolean; brush: Brush; photo: { key: string; blob: () => Promise<Blob> }; onChange: (m: Mask) => void; onDraw: () => void }) {
  const box = useRef<HTMLDivElement>(null), over = useRef<HTMLCanvasElement>(null), wet = useRef<HTMLCanvasElement>(null)
  const drag = useRef<string | null>(null), stroke = useRef<Point[]>([]), erase = useRef(false), grab = useRef<{ s: number; p: number; i: number; from: Point; was: Point[] } | null>(null), alive = useRef(true), latest = useRef(m)
  latest.current = m
  const [cursor, setCursor] = useState<Point | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(''), [frame, setFrame] = useState<[Point, Point] | null>(null)
  const painting = !brush.edit && (m.type === 'brush' || brush.on), smart = painting ? brush.snap : m.type === 'object' && !brush.edit, shape = JSON.stringify({ ...m, adjust: 0, name: 0, on: 0, amount: 0, cover: 0 })
  const W = ratio >= 1 ? 1 : ratio, H = ratio >= 1 ? 1 / ratio : 1 // frame size in long edges

  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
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
  // Looking at the photo starts as soon as the tool is chosen, so the first click does not wait for all of it.
  useEffect(() => { if (smart) look(photo.key, photo.blob).catch(() => {}) }, [smart, photo.key])

  const find = async (ask: Prompt, away: boolean) => {
    const slow = setTimeout(() => setBusy(isLoaded('see') ? 'Finding the object…' : 'Loading the model that finds objects…'), 150)
    setNote('')
    try {
      const { levels, best } = await select(await look(photo.key, photo.blob), ask)
      if (!alive.current) return
      const now = latest.current
      if (!levels.length) setNote('Nothing clear was found there. Try another spot, or drag a box around it.')
      else onChange({ ...now, strokes: [...now.strokes.map((s) => ({ ...s, levels: undefined })), { size: 0, feather: 0, erase: away, points: ask.points.slice(0, 1).map(round), area: levels[best], levels: levels.length > 1 ? levels : undefined, level: best }] })
    } catch (e) { if (alive.current) setNote((e as Error).message) } finally { clearTimeout(slow); if (alive.current) { setBusy(''); wet.current!.width = 1 } }
  }

  const px = () => box.current!.getBoundingClientRect()
  const at = (e: PointerEvent): Point => { const b = px(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height] }
  const far = (p: Point, q: Point) => { const b = px(); return Math.hypot((p[0] - q[0]) * b.width, (p[1] - q[1]) * b.height) }
  const near = (p: Point, q: Point) => far(p, q) < 16
  const turn = ((m.angle ?? 0) * Math.PI) / 180
  const side: Point = [m.a[0] + m.b[0] * Math.cos(turn), m.a[1] + m.b[0] * ratio * Math.sin(turn)], end: Point = [m.a[0] - (m.b[1] * Math.sin(turn)) / ratio, m.a[1] + m.b[1] * Math.cos(turn)]
  // The eraser has a firm edge, so going over a soft stroke takes its rim away too.
  const soft = () => (erase.current ? Math.min(brush.feather, 10) : brush.feather)
  const wetLine = (closed = false) => {
    const c = wet.current!, b = px(), p = stroke.current
    if (c.width !== Math.round(b.width)) { c.width = Math.round(b.width); c.height = Math.round(b.height) }
    const x = c.getContext('2d')!
    x.clearRect(0, 0, c.width, c.height)
    x.strokeStyle = erase.current ? '#fff' : 'rgb(255,70,60)'; x.lineWidth = closed ? 2 : 2 * brush.size * Math.max(b.width, b.height) * (1 - (brush.snap ? 0 : soft()) / 220); x.lineCap = x.lineJoin = 'round'
    x.beginPath(); x.moveTo(p[0][0] * c.width, p[0][1] * c.height); p.forEach((q) => x.lineTo(q[0] * c.width, q[1] * c.height)); if (p.length === 1) x.lineTo(p[0][0] * c.width + 0.1, p[0][1] * c.height)
    if (closed) { x.fillStyle = 'rgb(255 70 60 / 0.35)'; x.fill() } x.stroke()
  }
  const setPoly = (s: number, p: number, q: Point[] | null) => onChange({ ...m, strokes: m.strokes.map((x, i) => (i !== s ? x : { ...x, area: q ? x.area!.map((y, j) => (j === p ? q : y)) : x.area!.filter((_, j) => j !== p) })).filter((x) => !x.area || x.area.length) })
  const polys = brush.edit ? m.strokes.flatMap((s, i) => (s.area && !s.erase ? s.area.map((q, j) => ({ s: i, p: j, q })) : [])) : []
  const downEdit = (e: PointerEvent, p: Point) => {
    let best = { d: 13, s: -1, p: -1, i: -1 }
    for (const { s, p: k, q } of polys) q.forEach((v, i) => { const d = far(p, v); if (d < best.d) best = { d, s, p: k, i } })
    if (best.i >= 0) {
      const q = m.strokes[best.s].area![best.p]
      if (e.altKey) return setPoly(best.s, best.p, q.length > 3 ? q.filter((_, i) => i !== best.i) : null)
      grab.current = { s: best.s, p: best.p, i: best.i, from: p, was: q }; drag.current = 'point'; return
    }
    const b = px()
    for (const { s, p: k, q } of polys) q.forEach((v, i) => {
      const n = q[(i + 1) % q.length], ax = v[0] * b.width, ay = v[1] * b.height, ux = n[0] * b.width - ax, uy = n[1] * b.height - ay, t = clamp(((p[0] * b.width - ax) * ux + (p[1] * b.height - ay) * uy) / (ux * ux + uy * uy || 1)), d = Math.hypot(p[0] * b.width - ax - t * ux, p[1] * b.height - ay - t * uy)
      if (d < best.d - 3) best = { d: d + 3, s, p: k, i }
    })
    if (best.i >= 0) { const q = [...m.strokes[best.s].area![best.p]]; q.splice(best.i + 1, 0, p); grab.current = { s: best.s, p: best.p, i: best.i + 1, from: p, was: q }; drag.current = 'point'; setPoly(best.s, best.p, q); return }
    const inside = (q: Point[]) => q.reduce((c, a, i) => { const n = q[(i + 1) % q.length]; return a[1] > p[1] !== n[1] > p[1] && p[0] < ((n[0] - a[0]) * (p[1] - a[1])) / (n[1] - a[1]) + a[0] ? !c : c }, false)
    const hit = polys.find(({ q }) => inside(q))
    if (hit) { grab.current = { s: hit.s, p: hit.p, i: -1, from: p, was: [] }; stroke.current = [p]; drag.current = 'whole'; whole.current = m.strokes[hit.s] }
  }
  const whole = useRef<Stroke | null>(null)
  const down = async (e: PointerEvent) => {
    if (e.button || busy) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = at(e)
    onDraw(); setNote('')
    if (brush.edit) return downEdit(e, p)
    if (painting) { drag.current = 'paint'; erase.current = brush.erase || e.altKey; stroke.current = [p]; wetLine(); return }
    if (m.type === 'object') { drag.current = 'object'; erase.current = brush.take || e.altKey; stroke.current = [p]; return }
    if (m.type === 'shape') { drag.current = 'lasso'; erase.current = e.altKey; stroke.current = [p]; return }
    if (m.type === 'colour') { const c = await run<{ hue: number; grey: boolean }>('pick', { x: clamp(p[0]), y: clamp(p[1]) }); setNote(c.grey ? 'That spot is almost grey. Click a more colourful one, or use a brightness range.' : ''); if (!c.grey) onChange({ ...m, hue: c.hue, picked: true }); return }
    if (m.type === 'linear') {
      const mid: Point = [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2]
      drag.current = near(p, m.a) ? 'a' : near(p, m.b) ? 'b' : near(p, mid) ? 'move' : 'b'
      if (drag.current === 'b' && !near(p, m.b)) onChange({ ...m, a: p, b: p })
    }
    if (m.type === 'radial') {
      drag.current = near(p, m.a) ? 'move' : near(p, side) ? 'x' : near(p, end) ? 'y' : 'new'
      if (drag.current === 'new') onChange({ ...m, a: p, b: [0.01, 0.01], angle: 0 })
    }
  }
  const move = (e: PointerEvent) => {
    const p = at(e), k = drag.current
    if (painting) setCursor(p)
    if (!k) return
    if (k === 'paint' || k === 'lasso') { const l = stroke.current[stroke.current.length - 1]; if (Math.hypot((p[0] - l[0]) * W, (p[1] - l[1]) * H) > (k === 'lasso' ? 0.004 : brush.size * 0.12)) { stroke.current.push(round([clamp(p[0]), clamp(p[1])])); wetLine(k === 'lasso') } return }
    if (k === 'object') { if (far(p, stroke.current[0]) > 10 || frame) setFrame([stroke.current[0], [clamp(p[0]), clamp(p[1])]]); return }
    if (k === 'point') { const g = grab.current!, dx = p[0] - g.from[0], dy = p[1] - g.from[1], c = g.was[g.i]; setPoly(g.s, g.p, g.was.map((v, i) => { const f = i === g.i ? 1 : e.shiftKey ? Math.max(0, 1 - Math.hypot((v[0] - c[0]) * W, (v[1] - c[1]) * H) / 0.12) ** 2 : 0; return f ? round([v[0] + dx * f, v[1] + dy * f]) : v })); return }
    if (k === 'whole') { const g = grab.current!, dx = p[0] - g.from[0], dy = p[1] - g.from[1]; onChange({ ...m, strokes: m.strokes.map((s, i) => (i === g.s ? { ...s, area: whole.current!.area!.map((q) => q.map((v) => round([v[0] + dx, v[1] + dy]))) } : s)) }); return }
    if (m.type === 'linear') {
      if (k === 'move') { const dx = p[0] - (m.a[0] + m.b[0]) / 2, dy = p[1] - (m.a[1] + m.b[1]) / 2; onChange({ ...m, a: [m.a[0] + dx, m.a[1] + dy], b: [m.b[0] + dx, m.b[1] + dy] }) } else onChange({ ...m, [k]: p })
    } else if (k === 'move') onChange({ ...m, a: p })
    else {
      const dx = (p[0] - m.a[0]) * ratio, dy = p[1] - m.a[1]
      if (k === 'new') onChange({ ...m, b: [Math.max(0.01, Math.abs(p[0] - m.a[0])), Math.max(0.01, Math.abs(dy))] })
      else if (k === 'x') { let a = (Math.atan2(dy, dx) * 180) / Math.PI; if (Math.abs(a) < 3) a = 0; onChange({ ...m, angle: a, b: [Math.max(0.01, Math.hypot(dx, dy) / ratio), m.b[1]] }) }
      else onChange({ ...m, b: [m.b[0], Math.max(0.01, Math.abs(dy * Math.cos(turn) - dx * Math.sin(turn)))] })
    }
  }
  const up = () => {
    const k = drag.current, p = stroke.current
    drag.current = null; grab.current = null
    if (k === 'paint' && brush.snap) { const n = Math.min(8, p.length); find({ points: Array.from({ length: n }, (_, i) => p[Math.round((i * (p.length - 1)) / Math.max(1, n - 1))]) }, erase.current) }
    else if (k === 'paint') onChange({ ...m, strokes: [...m.strokes, { size: brush.size, feather: soft(), erase: erase.current, points: p }] })
    if (k === 'object') { const f = frame; setFrame(null); if (f) find({ points: [], box: [[Math.min(f[0][0], f[1][0]), Math.min(f[0][1], f[1][1])], [Math.max(f[0][0], f[1][0]), Math.max(f[0][1], f[1][1])]] }, erase.current); else find({ points: [p[0]] }, erase.current) }
    if (k === 'lasso') { const q = p.length > 5 ? simplify(p, ratio, 0.003) : []; if (q.length > 2) onChange({ ...m, strokes: [...m.strokes, { size: 0, feather: 0, erase: erase.current, points: [], area: [q] }] }); else wet.current!.width = 1 }
  }
  const dot = (p: Point, key: string, small = false) => <span key={key} data-dot className={`pointer-events-none absolute -translate-1/2 rounded-full border-white ${small ? 'size-2.5 border bg-black/70' : 'size-3.5 border-2 bg-black/50'}`} style={{ left: `${p[0] * 100}%`, top: `${p[1] * 100}%` }} />
  const X = ratio * 1000, line = { fill: 'none', stroke: '#fff', strokeWidth: 1.25, vectorEffect: 'non-scaling-stroke' } as const, draw = (q: Point[]) => q.map(([a, b], i) => `${i ? 'L' : 'M'}${a * X} ${b * 1000}`).join('') + 'Z'
  return (
    <div ref={box} data-mask-layer aria-busy={!!busy} className={`absolute inset-0 touch-none overflow-hidden ${busy ? 'cursor-progress' : painting ? 'cursor-none' : brush.edit ? 'cursor-default' : m.type === 'brightness' ? '' : 'cursor-crosshair'}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setCursor(null)}>
      <canvas ref={over} width={1} height={1} className="pointer-events-none absolute inset-0 size-full" />
      <canvas ref={wet} width={1} height={1} className="pointer-events-none absolute inset-0 size-full opacity-60" />
      {!painting && <svg viewBox={`0 0 ${X} 1000`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
        {polys.map(({ s, p, q }) => <path key={`${s}.${p}`} d={draw(q)} {...line} />)}
        {!brush.edit && m.type === 'linear' && <path d={`M${m.a[0] * X} ${m.a[1] * 1000}L${m.b[0] * X} ${m.b[1] * 1000}`} {...line} />}
        {!brush.edit && m.type === 'radial' && <ellipse rx={m.b[0] * X} ry={m.b[1] * 1000} transform={`translate(${m.a[0] * X} ${m.a[1] * 1000}) rotate(${m.angle ?? 0})`} {...line} />}
        {frame && <path d={draw([frame[0], [frame[1][0], frame[0][1]], frame[1], [frame[0][0], frame[1][1]]])} {...line} />}
      </svg>}
      {polys.flatMap(({ s, p, q }) => q.map((v, i) => dot(v, `${s}.${p}.${i}`, true)))}
      {!painting && !brush.edit && m.type === 'linear' && <>{dot(m.a, 'a')}{dot([(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2], 'm')}{dot(m.b, 'b')}</>}
      {!painting && !brush.edit && m.type === 'radial' && <>{dot(m.a, 'c')}{dot(side, 'x')}{dot(end, 'y')}</>}
      {painting && cursor && !busy && <span className="pointer-events-none absolute -translate-1/2 rounded-full border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.5)]" style={{ left: `${cursor[0] * 100}%`, top: `${cursor[1] * 100}%`, width: `${((2 * brush.size) / W) * 100}%`, aspectRatio: 1 }} />}
      {(busy || note) && <p role="status" className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-1 text-white">{busy || note}</p>}
    </div>
  )
}
