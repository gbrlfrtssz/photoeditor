/* The Harmony tab: six colour wheels to choose from, and the chosen one to turn. */
import { useEffect, useMemo, useRef, type PointerEvent } from 'react'
import Dial from './Dial'
import { toneColour } from './engine'
import { HARMONIES, harmonise, hsv, lines, mainHue, newHarmony } from './harmony'
import { Mark } from './pencil'
import type { Pixels } from './Scope'
import type { Config, Harmony } from './types'

const turn = (h: number) => ((h - 150) * Math.PI) / 180 // yellow on top, red on the left
function paint(c: HTMLCanvasElement, h: Harmony, size: number, dots?: number[][]) {
  const x = c.getContext('2d')!, d = Math.min(2, devicePixelRatio || 1), R = (size * d) / 2, r = R * 0.84, big = !!dots
  c.width = c.height = size * d
  const ring = x.createConicGradient(turn(0), R, R)
  for (let i = 0; i <= 12; i++) ring.addColorStop(i / 12, `hsl(${i * 30} 92% 60%)`)
  x.beginPath(); x.arc(R, R, r, 0, 7); x.fillStyle = ring; x.fill()
  const white = x.createRadialGradient(R, R, 0, R, R, r); white.addColorStop(0, '#fff'); white.addColorStop(1, '#fff0'); x.fillStyle = white; x.fill()
  if (big) { x.fillStyle = '#1313138c'; x.fill() }
  const L = lines(h)
  x.strokeStyle = '#fff'; x.lineWidth = 1.5 * d
  for (const { at } of L) { x.beginPath(); x.moveTo(R, R); x.lineTo(R + Math.cos(turn(at)) * r, R + Math.sin(turn(at)) * r); x.stroke() }
  if (dots) { const f = harmonise(h); for (const p of dots) { const q = [...p]; f(q, 0); const [hue, s] = hsv(q[0], q[1], q[2]), a = turn(hue); x.beginPath(); x.arc(R + Math.cos(a) * s * r, R + Math.sin(a) * s * r, 2 * d, 0, 7); x.fillStyle = `rgb(${q.map((v) => Math.round(v * 255))})`; x.fill(); x.strokeStyle = '#ffffffa0'; x.lineWidth = 0.7 * d; x.stroke() } }
  for (const { at } of L) { const own = Math.abs(((at - h.hue + 540) % 360) - 180) < 0.5; x.beginPath(); x.arc(R + Math.cos(turn(at)) * r, R + Math.sin(turn(at)) * r, (big ? (own ? 8 : 5) : own ? 4 : 3) * d, 0, 7); x.fillStyle = `hsl(${at} 90% 55%)`; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 1.5 * d; x.stroke() }
}
function Mini({ h }: { h: Harmony }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => paint(ref.current!, h, 48), [h.type, h.hue])
  return <canvas ref={ref} aria-hidden />
}

/** `was` is the picture before any edit. The main colour is read from it with the rest of the edit on top, so it is the colour you see. */
export default function HarmonyBar({ config, was, onChange }: { config: Config; was: Pixels | null; onChange: (c: Config) => void }) {
  const h = config.harmony ?? null, ref = useRef<HTMLCanvasElement>(null), last = useRef(newHarmony('mono', 0)), key = JSON.stringify({ ...config, harmony: 0, masks: 0, glow: 0 })
  const px = useMemo(() => {
    if (!was) return []
    const f = toneColour({ ...config, harmony: null }), n = was.data.length / 4, by = Math.max(1, Math.floor(n / 4000)), out: number[][] = []
    for (let i = 0; i < n; i += by) { const q = i * 4, o = [0, 0, 0]; f(was.data[q] / 255, was.data[q + 1] / 255, was.data[q + 2] / 255, o, 0); out.push(o) }
    return out
  }, [was, key])
  const hue = useMemo(() => (px.length ? mainHue(px) : 212), [px])
  const dots = useMemo(() => { const c = px.filter((p) => { const q = hsv(p[0], p[1], p[2]); return q[1] * q[2] > 0.08 }); return Array.from({ length: Math.min(60, c.length) }, (_, i) => c[Math.floor(((i + 0.5) * c.length) / Math.min(60, c.length))]) }, [px])
  if (h) last.current = h
  const set = (v: Partial<Harmony>) => h && onChange({ ...config, harmony: { ...h, ...v } })
  useEffect(() => { if (h && ref.current) paint(ref.current, h, 112, dots) }, [h, dots])
  const aim = (e: PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); set({ hue: Math.round(((Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180) / Math.PI + 510) % 360) }) }
  return <>
    <div className="harmonies" role="group" aria-label="Colour harmony">
      <button aria-pressed={!h} onClick={() => onChange({ ...config, harmony: null })}><span className="none">{!h && <Mark />}</span>None</button>
      {HARMONIES.map(([type, label]) => <button key={type} aria-pressed={h?.type === type} disabled={!was && !h} onClick={() => onChange({ ...config, harmony: h ? { ...h, type } : { ...last.current, type, hue } })}><span><Mini h={{ type, hue: h?.hue ?? hue, amount: 0, skin: false }} />{h?.type === type && <Mark />}</span>{label}</button>)}
    </div>
    {h ? <div className="harmony">
      <canvas ref={ref} className="turn" tabIndex={0} role="slider" aria-label="Main colour. Drag around the wheel, or use the arrow keys." title="Drag to change the main colour. Double-click for the colour the picture has most of." aria-valuemin={0} aria-valuemax={359} aria-valuenow={h.hue}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); aim(e) }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) aim(e) }} onDoubleClick={() => set({ hue })}
        onKeyDown={(e) => { const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); set({ hue: (h.hue + d + 360) % 360 }) } }} />
      <div><span>Strength</span><Dial name="Harmony strength ring" knob={{ key: 'harmony', label: 'Strength', min: 0, max: 100, reset: 70 }} value={h.amount} onChange={(amount) => set({ amount })} /></div>
      <div className="opts"><label title="Keeps colours that look like skin. Wood and sand can count as skin too."><button className="switch" role="switch" aria-checked={h.skin} aria-label="Protect skin" onClick={() => set({ skin: !h.skin })}><span /></button>Protect skin</label>
        <button disabled={h.hue === hue} onClick={() => set({ hue })}>Main colour</button></div>
    </div> : <p className="grid h-[112px] place-items-center px-4 text-center text-dim">Choose a wheel. The colours of the picture move towards its lines.</p>}
  </>
}
