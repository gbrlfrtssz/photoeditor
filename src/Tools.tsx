/* The new tools: crop, remove, lens, and looks of one's own. */
import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import Dial, { Names, type Knob } from './Dial'
import { IconButton } from './chrome'
import { Mark } from './pencil'
import { ASPECTS, boxRatio, fitRect, isCropped, isTurned, plainGeo, type Geo, type Lens, type Rect } from './geo'
import { lensBase, type Known } from './lens'
import type { Spot } from './erase'

const TURN: Knob[] = [{ key: 'angle', label: 'Straighten', min: -45, max: 45, unit: 0.1, snap: 0.1, big: 50, suffix: '°' }, { key: 'vertical', label: 'Vertical', min: -100, max: 100 }, { key: 'horizontal', label: 'Horizontal', min: -100, max: 100 }]
const shape = (a: number) => { const w = a >= 1 ? 26 : 26 * a, h = a >= 1 ? 26 / a : 26; return <rect x={(40 - w) / 2} y={(32 - h) / 2} width={w} height={h} rx="1.5" /> }

/** The shapes, then what turns the photo inside the frame. */
export function CropBar({ geo, ratio, knob, onKnob, onChange }: { geo: Geo; ratio: number; knob: string; onKnob: (k: string) => void; onChange: (g: Geo) => void }) {
  const box = boxRatio(ratio, geo), k = TURN.find((x) => x.key === knob)!
  const pick = (id: string, a: number) => onChange({ ...geo, aspect: id, rect: a > 0 ? fitRect(a, box, geo.rect) : a === 0 ? { x: 0, y: 0, w: 1, h: 1 } : geo.rect })
  return <>
    <div className="chips shapes" role="group" aria-label="Shape of the crop">
      {ASPECTS.map(([id, n, a]) => <button key={id} className="chip" aria-pressed={geo.aspect === id} onClick={() => pick(id, a)}><span><svg viewBox="0 0 40 32" width="40" height="32" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={a < 0 ? '3 3' : undefined} aria-hidden>{shape(a > 0 ? a : a ? 1.3 : box)}</svg>{geo.aspect === id && <Mark />}</span>{n}</button>)}
    </div>
    <Names list={TURN.map((x) => [x.key, x.label])} now={knob} moved={(x) => !!geo[x as 'angle']} onPick={onKnob} />
    <Dial name={`${k.label} ring`} knob={k} value={geo[knob as 'angle']} onChange={(v) => onChange({ ...geo, [knob]: v })} />
  </>
}
/** What floats over the photo while it is cropped. */
export const CropTools = ({ geo, onChange }: { geo: Geo; onChange: (g: Geo) => void }) => {
  const turn = () => { const r = geo.rect, a = ASPECTS.find((x) => x[0] === geo.aspect)![2]; onChange({ ...geo, turn: (geo.turn + 1) % 4, aspect: a > 0 && a !== 1 ? ASPECTS.find((x) => Math.abs(x[2] - 1 / a) < 0.01)?.[0] ?? 'free' : geo.aspect, rect: { x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w } }) }
  return <>
    <IconButton icon="turn" label="Turn 90°" onClick={turn} />
    <IconButton icon="flip" label="Mirror" onClick={() => onChange({ ...geo, flip: !geo.flip, angle: -geo.angle, horizontal: -geo.horizontal, rect: { ...geo.rect, x: 1 - geo.rect.x - geo.rect.w } })} />
    <button className="px-3 py-2 font-medium disabled:opacity-40" disabled={!isCropped(geo) && !isTurned(geo)} onClick={() => onChange({ ...plainGeo(), lens: geo.lens })}>Reset</button>
  </>
}

const SIDES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
/** The frame over the photo. Corners and edges change it, a drag inside moves it. */
export function CropLayer({ geo, ratio, turning, size, onChange }: { geo: Geo; ratio: number; turning: boolean; size: [number, number]; onChange: (g: Geo) => void }) {
  const box = useRef<HTMLDivElement>(null), drag = useRef<{ s: string; x: number; y: number; r: Rect } | null>(null), [held, setHeld] = useState(false), R = boxRatio(ratio, geo), a = ASPECTS.find((x) => x[0] === geo.aspect)![2], lock = a > 0 ? a / R : a === 0 ? 1 : 0, r = geo.rect
  const down = (s: string) => (e: PE) => { if (e.button) return; e.stopPropagation(); e.preventDefault(); box.current!.setPointerCapture(e.pointerId); drag.current = { s, x: e.clientX, y: e.clientY, r }; setHeld(true) }
  const move = (e: PE) => {
    const d = drag.current
    if (!d) return
    const b = box.current!.getBoundingClientRect(), dx = (e.clientX - d.x) / b.width, dy = (e.clientY - d.y) / b.height, o = d.r, MIN = 0.12
    if (d.s === 'in') return onChange({ ...geo, rect: { ...o, x: Math.min(1 - o.w, Math.max(0, o.x + dx)), y: Math.min(1 - o.h, Math.max(0, o.y + dy)) } })
    const W = d.s.includes('w'), E = d.s.includes('e'), N = d.s.includes('n'), S = d.s.includes('s')
    let w = o.w + (E ? dx : W ? -dx : 0), h = o.h + (S ? dy : N ? -dy : 0)
    const mw = W ? o.x + o.w : E ? 1 - o.x : 1, mh = N ? o.y + o.h : S ? 1 - o.y : 1
    if (lock) { if (d.s.length === 1 && (N || S)) w = h * lock; else if (d.s.length === 1) h = w / lock; else if (w / lock > h) h = w / lock; else w = h * lock; w = Math.max(MIN, Math.min(w, mw, mh * lock)); h = w / lock } else { w = Math.max(MIN, Math.min(w, mw)); h = Math.max(MIN, Math.min(h, mh)) }
    const x = W ? o.x + o.w - w : E ? o.x : lock ? Math.min(1 - w, Math.max(0, o.x + (o.w - w) / 2)) : o.x, y = N ? o.y + o.h - h : S ? o.y : lock ? Math.min(1 - h, Math.max(0, o.y + (o.h - h) / 2)) : o.y
    onChange({ ...geo, rect: { x, y, w, h } })
  }
  const up = () => { drag.current = null; setHeld(false) }
  const place = { left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }
  return (
    <div ref={box} className="crop" data-held={held} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="cut" style={place} onPointerDown={down('in')}>
        <span className="grid" data-fine={turning} data-on={held || turning} />
        {SIDES.map((s) => <span key={s} className={`grip ${s}`} onPointerDown={down(s)} />)}
        <span className="num size">{Math.round(size[0] * r.w)} × {Math.round(size[1] * r.h)}</span>
      </div>
    </div>
  )
}

/** Paint, let go, gone. */
export function RemoveLayer({ size, busy, onStroke }: { size: number; busy: string; onStroke: (p: [number, number][]) => void }) {
  const c = useRef<HTMLCanvasElement>(null), pts = useRef<[number, number][]>([]), on = useRef(false), [cur, setCur] = useState<[number, number] | null>(null)
  const at = (e: PE): [number, number] => { const b = c.current!.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height] }
  const line = () => { const k = c.current!, x = k.getContext('2d')!, W = k.width, H = k.height; x.clearRect(0, 0, W, H); x.lineCap = x.lineJoin = 'round'; x.lineWidth = size * Math.max(W, H); x.strokeStyle = '#ff5a4e'; x.beginPath(); pts.current.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a * W, b * H)); if (pts.current.length === 1) x.lineTo(pts.current[0][0] * W + 0.1, pts.current[0][1] * H); x.stroke() }
  useEffect(() => { if (!busy) { const k = c.current!; k.getContext('2d')!.clearRect(0, 0, k.width, k.height); pts.current = [] } }, [busy])
  useEffect(() => { const k = c.current!, o = new ResizeObserver(() => { k.width = k.clientWidth; k.height = k.clientHeight }); o.observe(k); return () => o.disconnect() }, [])
  const end = () => { if (!on.current) return; on.current = false; onStroke(pts.current) }
  return (
    <div className="absolute inset-0 cursor-none touch-none" onPointerDown={(e) => { if (e.button || busy) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); on.current = true; pts.current = [at(e)]; setCur(at(e)); line() }}
      onPointerMove={(e) => { setCur(at(e)); if (on.current) { pts.current.push(at(e)); line() } }} onPointerUp={(e) => { end(); if (e.pointerType === 'touch') setCur(null) }} onPointerCancel={() => { on.current = false; setCur(null) }} onPointerLeave={() => !on.current && setCur(null)}>
      <canvas ref={c} className={`wipe ${busy ? 'busy' : ''}`} aria-hidden />
      {cur && !busy && c.current && <span className="tip" style={{ left: `${cur[0] * 100}%`, top: `${cur[1] * 100}%`, width: size * Math.max(c.current.clientWidth, c.current.clientHeight) }} />}
      {busy && <p role="status" className="absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-[#131313]/90 px-4 py-2 font-medium whitespace-nowrap">{busy}</p>}
    </div>
  )
}
export function RemoveBar({ spots, size, chosen, onSize, onChoose, onChange }: { spots: Spot[]; size: number; chosen: string; onSize: (v: number) => void; onChoose: (id: string) => void; onChange: (s: Spot[]) => void }) {
  const s = spots.find((x) => x.id === chosen)
  return <>
    <div className="chips">
      {spots.map((x, i) => <button key={x.id} className="chip" aria-pressed={x.id === chosen} aria-label={`Removed spot ${i + 1}`} onClick={() => onChoose(x.id === chosen ? '' : x.id)}><span>{x.thumb && <img src={x.thumb} alt="" className={`size-full object-cover ${x.on ? '' : 'opacity-40'}`} />}{x.id === chosen && <Mark />}</span>Spot {i + 1}</button>)}
      <span className={spots.length ? 'ml-2' : 'mx-auto'}>{spots.length ? 'Paint over more' : 'Paint over what you want gone, then let go.'}</span>
    </div>
    <div className="maskrow">
      {s ? <><button className="btn" onClick={() => onChange(spots.map((x) => (x.id === s.id ? { ...x, on: !x.on } : x)))}>{s.on ? 'Bring it back' : 'Remove again'}</button><span className="flex-1" /><IconButton icon="bin" label="Delete this spot" onClick={() => { onChoose(''); onChange(spots.filter((x) => x.id !== s.id)) }} /></>
        : <><span className="font-medium">Brush</span><input type="range" className="range" aria-label="Brush size" min={10} max={160} value={Math.round(size * 1000)} onChange={(e) => onSize(Number(e.target.value) / 1000)} /><span className="brushdot"><i style={{ width: 8 + size * 200, height: 8 + size * 200 }} /></span></>}
    </div>
  </>
}

const PARTS = [['distortion', 'Distortion'], ['vignetting', 'Vignetting'], ['fringing', 'Fringing']]
export function LensBar({ lens, guess, camera, jpegOfRaw, knob, onKnob, onChange, onChoose, onGuess }: { lens: Lens; guess: Known | null; camera: string; jpegOfRaw: boolean; knob: string; onKnob: (k: string) => void; onChange: (l: Lens) => void; onChoose: () => void; onGuess: () => void }) {
  const hand = lens.from === 'hand', rest = hand ? 0 : 100, [key, label] = PARTS.find((x) => x[0] === knob)!, k: Knob = { key: key + lens.from, label, min: hand ? -100 : 0, max: hand ? 100 : 200, reset: rest, suffix: hand ? undefined : '%' }, name = lens.name || guess?.n || ''
  const note = jpegOfRaw ? 'The camera already corrected this JPEG' : lens.from === 'camera' ? 'Correction written by the camera' : hand ? 'Your own values' : lens.from === 'list' ? (lens.found ? 'Found in the photo' : 'Chosen by you') : /^X|^GFX/.test(camera) ? 'Fujifilm JPEGs are usually corrected already' : guess ? 'Turn it on to correct this photo' : 'Nothing found for this photo'
  return <>
    <div className="lensrow"><button role="switch" aria-checked={lens.on && !jpegOfRaw} disabled={jpegOfRaw} aria-label="Lens correction" className="switch disabled:opacity-40" onClick={() => (lens.profile ? onChange({ ...lens, on: !lens.on }) : guess ? onGuess() : onChoose())}><span /></button>
      <button className="lensname" onClick={onChoose} disabled={jpegOfRaw}><span>{name || 'Choose your lens'}</span><small>{note}</small></button></div>
    <div className={lens.on && !jpegOfRaw ? '' : 'pointer-events-none opacity-40'} inert={!lens.on || jpegOfRaw}>
      <Names list={PARTS as [string, string][]} now={knob} moved={(x) => lens.on && lens[x as 'distortion'] !== rest} onPick={onKnob} />
      <Dial name={`${label} ring`} knob={k} value={lens[knob as 'distortion']} onChange={(v) => onChange({ ...lens, [knob]: v })} /></div>
  </>
}

function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} aria-label={label} className="sheet" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}><div>{children}</div></dialog>
}
/** The list of measured lenses. Without a search it starts with those that fit the camera. */
export function LensSheet({ now, camera, onPick, onClose }: { now: string; camera: string; onPick: (l: Known | null) => void; onClose: () => void }) {
  const [q, setQ] = useState(''), [all, setAll] = useState<Known[] | null>(null), [bad, setBad] = useState(false), plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, ''), words = q.split(/\s+/).map(plain).filter(Boolean)
  useEffect(() => { lensBase().then((b) => setAll(b.lenses), () => setBad(true)) }, [])
  const fuji = !camera || /^X|^GFX/.test(camera), list = (all ?? []).filter((l) => { const n = plain(l.n); return words.length ? words.every((w) => n.includes(w)) : !fuji || l.m.includes('Fujifilm X') }).sort((a, b) => a.n.localeCompare(b.n, 'en', { numeric: true }))
  return <Sheet label="Choose your lens" onClose={onClose}><h2>Your lens</h2><p className="mt-1 text-dim">Remembered for photos that do not name their lens.</p>
    <input className="field mt-4 mb-2" aria-label="Search lenses" placeholder="Search, such as 7artisans 18" value={q} onChange={(e) => setQ(e.target.value)} />
    <ul className="lenses"><li><button className="row" onClick={() => onPick(null)}><span>Set by hand<small>For a lens that is not in the list</small></span></button></li>
      {list.slice(0, 80).map((l) => <li key={l.n + l.c}><button className="row" aria-pressed={l.n === now} onClick={() => onPick(l)}>{l.n}{l.n === now && <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="m4 10.500 4 4 8-9" /></svg>}</button></li>)}
      <li className="py-3 text-dim">{bad ? 'The list of lenses did not load. Close this and try again.' : !all ? 'Loading the list…' : !list.length ? 'No lens with that name. Set it by hand instead.' : list.length > 80 ? 'Search to see more.' : ''}</li></ul></Sheet>
}
export function SaveSheet({ src, start, onSave, onClose, note = 'Keeps light, colour, curves, grain and glow. Crop, masks and removed spots stay with this photo.' }: { note?: string; src: string; start: string; onSave: (n: string) => void; onClose: () => void }) {
  const [n, setN] = useState(start)
  return <Sheet label="Save this look" onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); if (n.trim()) onSave(n.trim()) }}><img src={src} alt="" className="mb-5 aspect-[3/2] w-full object-cover" /><h2>Save this look</h2>
    <input className="field mt-4 mb-3" aria-label="Name of the look" placeholder="Name of the look" maxLength={40} value={n} onChange={(e) => setN(e.target.value)} />
    <p className="text-dim">{note}</p>
    <div className="mt-5 flex justify-end gap-2"><button type="button" className="quiet" onClick={onClose}>Cancel</button><button className="btn-main" disabled={!n.trim()}>Save look</button></div></form></Sheet>
}
