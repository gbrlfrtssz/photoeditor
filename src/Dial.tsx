import { useCallback, useEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { calm } from './pencil'

/** `unit` is what one step of the ring is worth; `big` is how many steps lie between two numbers on it. */
export interface Knob { key: string; label: string; min: number; max: number; reset?: number; unit?: number; big?: number; snap?: number; suffix?: string }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const STEP = 0.031, tidy = (v: number, by: number) => Number((Math.round(v / by) * by).toFixed(3))
const text = (k: Knob, v: number) => `${v < 0 ? '−' : v > 0 && k.min < 0 ? '+' : ''}${(k.unit ?? 1) < 1 ? Math.abs(v).toFixed(k.snap ? 1 : 2) : Math.abs(Math.round(v))}${k.suffix ?? ''}`

/** The ring of a lens in place of a slider: drag or flick it, use the wheel or the arrow keys, double-click to go back to rest. */
export default function Dial({ knob, value, name, onChange }: { knob: Knob; value: number; name?: string; onChange: (v: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), u = knob.unit ?? 1, at = useRef(value), sent = useRef(value), held = useRef<{ x: number; t: number; speed: number } | null>(null), spin = useRef(0), glide = useRef(0), live = useRef({ knob, onChange }), wheel = useRef(0)
  live.current = { knob, onChange }
  const draw = useCallback(() => {
    const c = ref.current, x = c?.getContext('2d')
    if (!c || !x || !c.clientWidth) return
    const { knob: k } = live.current, u = k.unit ?? 1, w = c.clientWidth, h = c.clientHeight, d = Math.min(2, devicePixelRatio || 1), now = at.current / u, big = k.big ?? 20, every = big > 12 ? 2 : 1
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d) }
    x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h)
    const R = Math.min(w / 2, 430), cx = w / 2, base = 50, rest = Math.round((k.reset ?? 0) / u)
    for (let t = Math.ceil(k.min / u - 1e-6); t <= k.max / u + 1e-6; t += every) { // the marks sit on a cylinder, so they close up and fade towards its sides
      const a = (t - now) * STEP
      if (Math.abs(a) > 1.5) continue
      const px = cx + R * Math.sin(a), f = Math.cos(a), main = t % big === 0
      x.globalAlpha = f * (main ? 0.95 : 0.5); x.fillStyle = t === rest ? '#b3d1e8' : '#f1f1f1'; x.fillRect(px - 0.6, base, t === rest ? 2 : 1.2, main ? 20 : t % (big / 2) === 0 ? 14 : 9)
      if (main) { x.globalAlpha = f * f * 0.8 * clamp(Math.abs(px - cx) / 40, 0, 1); x.font = '500 14px Barlow, sans-serif'; x.textAlign = 'center'; x.fillText(String(Math.abs(Number((t * u).toFixed(1)))), px, base + 38) }
    }
    x.globalAlpha = 1; x.fillStyle = '#b3d1e8'; x.beginPath(); x.moveTo(cx - 5, base - 9); x.lineTo(cx + 5, base - 9); x.lineTo(cx, base - 2); x.fill()
    x.fillStyle = '#f1f1f1'; x.font = '500 30px Barlow, sans-serif'; x.textAlign = 'center'; x.fillText(text(k, sent.current), cx, 32)
  }, [])
  const go = (v: number, by?: number) => { const { knob: k, onChange } = live.current; at.current = clamp(v, k.min, k.max); const s = tidy(at.current, by ?? k.unit ?? 1); if (s !== sent.current) { sent.current = s; onChange(s) } draw() }
  const rest = () => { const k = live.current.knob, u = k.unit ?? 1, z = k.reset ?? 0; go(Math.abs(at.current - z) < 2.5 * u && !k.snap ? z : at.current, k.snap); ease(sent.current) }
  const ease = (to: number) => { cancelAnimationFrame(glide.current); if (calm()) { at.current = to; return draw() } const f = () => { if (held.current || spin.current) return; at.current += (to - at.current) * 0.24; if (Math.abs(to - at.current) < 0.1 * (live.current.knob.unit ?? 1)) at.current = to; draw(); if (at.current !== to) glide.current = requestAnimationFrame(f) }; f() }
  useEffect(() => { if (value !== sent.current) { sent.current = value; if (!held.current && !spin.current) ease(value) } else draw() }, [value, knob.key])
  useEffect(() => { cancelAnimationFrame(spin.current); spin.current = 0; at.current = sent.current = value; draw() }, [knob.key])
  useEffect(() => {
    const c = ref.current!, o = new ResizeObserver(draw); o.observe(c); document.fonts?.ready.then(draw)
    const roll = (e: WheelEvent) => { e.preventDefault(); const u = live.current.knob.unit ?? 1, by = live.current.knob.snap ?? 2 * u; if (live.current.knob.snap && e.timeStamp - wheel.current < 120) return; wheel.current = e.timeStamp; go(sent.current - Math.sign(e.deltaY || e.deltaX) * by, live.current.knob.snap) }
    c.addEventListener('wheel', roll, { passive: false })
    return () => { o.disconnect(); c.removeEventListener('wheel', roll); cancelAnimationFrame(spin.current); cancelAnimationFrame(glide.current) }
  }, [])
  const free = (e: PointerEvent) => {
    if (!held.current) return
    let s = e.timeStamp - held.current.t > 80 ? 0 : held.current.speed, last = performance.now()
    held.current = null
    if (calm() || Math.abs(s) < 0.02 * u) return rest()
    const f = (t: number) => { const dt = t - last; last = t; s *= 0.994 ** dt; go(at.current + s * dt); if (Math.abs(s) > 0.008 * u && at.current > knob.min && at.current < knob.max) spin.current = requestAnimationFrame(f); else { spin.current = 0; rest() } }
    spin.current = requestAnimationFrame(f)
  }
  return (
    <canvas ref={ref} className="dial" tabIndex={0} role="slider" aria-label={name ?? knob.label} aria-valuemin={knob.min} aria-valuemax={knob.max} aria-valuenow={value} aria-valuetext={text(knob, value)} title="Drag, or use the mouse wheel. Double-click to reset."
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); cancelAnimationFrame(spin.current); cancelAnimationFrame(glide.current); spin.current = 0; held.current = { x: e.clientX, t: e.timeStamp, speed: 0 } }}
      onPointerMove={(e) => { const h = held.current; if (!h) return; const dv = (-(e.clientX - h.x) * u) / (Math.min(e.currentTarget.clientWidth / 2, 430) * STEP), dt = Math.max(1, e.timeStamp - h.t); h.speed = h.speed * 0.6 + (dv / dt) * 0.4; h.x = e.clientX; h.t = e.timeStamp; go(at.current + dv) }}
      onPointerUp={free} onPointerCancel={free} onDoubleClick={() => { cancelAnimationFrame(spin.current); spin.current = 0; go(knob.reset ?? 0); ease(sent.current) }}
      onKeyDown={(e: KeyboardEvent) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); go(sent.current + d * (knob.snap ?? u), knob.snap) } }} />
  )
}

/** The names over the ring. A dot marks the ones that were changed. */
export const Names = ({ list, now, moved, onPick, children }: { list: [string, string][]; now: string; moved?: (k: string) => boolean; onPick: (k: string) => void; children?: ReactNode }) => (
  <div className="names">{list.map(([k, n]) => <button key={k} aria-pressed={k === now} onClick={() => onPick(k)}>{n}{moved?.(k) && <i />}</button>)}{children}</div>
)
