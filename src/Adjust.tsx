import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { BANDS, CHANNELS, COLOUR, DETAIL, EFFECTS, LIGHT, ZONES, spline, type Control } from './config'
import { FILMS } from './recipeData'
import type { BandName, Channel, Config, Point, Wheel } from './types'

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export function Slider({ label, value, min, max, step = 1, reset = 0, track, onChange }: { label: string; value: number; min: number; max: number; step?: number; reset?: number; track?: string; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => { const v = Number(draft); if (draft !== null && draft.trim() !== '' && Number.isFinite(v)) onChange(clamp(v, min, max)); setDraft(null) }
  return (
    <div className="grid grid-cols-[6.5rem_1fr_3.2rem] items-center gap-2" onDoubleClick={() => onChange(reset)} title="Double-click to reset">
      <span className={value !== reset ? '' : 'text-dim'}>{label}</span>
      <input type="range" aria-label={label} className={`range ${value !== reset ? 'moved' : ''}`} style={track ? ({ '--track': track } as object) : undefined} {...{ min, max, step, value }} onChange={(e) => onChange(Number(e.target.value))} />
      <input aria-label={`${label} value`} inputMode="decimal" className="w-full rounded bg-transparent px-1 text-right tabular-nums hover:bg-raised focus:bg-raised" value={draft ?? (step < 1 ? value.toFixed(2) : Math.round(value))}
        onDoubleClick={(e) => e.stopPropagation()} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
    </div>
  )
}

function WheelPad({ name, value, onChange }: { name: string; value: Wheel; onChange: (v: Wheel) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const a = (value.hue * Math.PI) / 180, r = value.saturation / 2
  const move = (e: PointerEvent) => {
    if (e.type === 'pointermove' && !e.buttons) return
    const b = ref.current!.getBoundingClientRect()
    const x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5
    onChange({ ...value, hue: Math.round(((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360), saturation: Math.round(clamp(Math.hypot(x, y) * 200, 0, 100)) })
  }
  const key = (e: KeyboardEvent) => {
    const d: Record<string, Partial<Wheel>> = { ArrowLeft: { hue: (value.hue + 355) % 360 }, ArrowRight: { hue: (value.hue + 5) % 360 }, ArrowUp: { saturation: clamp(value.saturation + 3, 0, 100) }, ArrowDown: { saturation: clamp(value.saturation - 3, 0, 100) } }
    if (d[e.key]) { e.preventDefault(); onChange({ ...value, ...d[e.key] }) }
  }
  return (
    <div className="text-center">
      <div ref={ref} tabIndex={0} role="slider" aria-label={`${name} colour. Left and right change hue, up and down change strength.`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value.saturation} aria-valuetext={`hue ${value.hue}, strength ${value.saturation}`}
        className="relative mx-auto aspect-square w-full max-w-28 cursor-crosshair touch-none rounded-full"
        style={{ background: 'radial-gradient(circle closest-side,#6b6b6b,transparent 95%),conic-gradient(#c94f4f,#c9c94f,#4fc94f,#4fc9c9,#4f4fc9,#c94fc9,#c94f4f)' }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e) }} onPointerMove={move} onKeyDown={key} onDoubleClick={() => onChange({ ...value, hue: 0, saturation: 0 })}>
        <span className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-white bg-black/40" style={{ left: `${50 + Math.sin(a) * r}%`, top: `${50 - Math.cos(a) * r}%` }} />
      </div>
      <div className="mt-1 capitalize">{name}</div>
      <input type="range" aria-label={`${name} brightness`} title="Brightness. Double-click to reset" className={`range ${value.luminance ? 'moved' : ''}`} min={-100} max={100} value={value.luminance} onChange={(e) => onChange({ ...value, luminance: Number(e.target.value) })} onDoubleClick={() => onChange({ ...value, luminance: 0 })} />
    </div>
  )
}

function Curve({ curves, onChange }: { curves: Config['curves']; onChange: (c: Config['curves']) => void }) {
  const [ch, setCh] = useState<Channel>('rgb')
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<number | null>(null)
  const pts = curves[ch], colour = CHANNELS.find((c) => c[0] === ch)![2]
  const set = (p: Point[]) => onChange({ ...curves, [ch]: p })
  const place = (i: number, x: number, y: number) => {
    const lo = i ? pts[i - 1][0] + 0.02 : 0, hi = i < pts.length - 1 ? pts[i + 1][0] - 0.02 : 1
    set(pts.map((p, j) => (j === i ? [clamp(x, lo, hi), clamp(y, 0, 1)] : p)))
  }
  const at = (e: PointerEvent): Point => { const b = svg.current!.getBoundingClientRect(); return [clamp((e.clientX - b.left) / b.width, 0, 1), clamp(1 - (e.clientY - b.top) / b.height, 0, 1)] }
  const down = (e: PointerEvent) => {
    const [x, y] = at(e)
    svg.current!.setPointerCapture(e.pointerId)
    const near = pts.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < 0.06)
    if (near >= 0) { drag.current = near; return }
    if (pts.length >= 16 || x <= pts[0][0] + 0.02 || x >= pts[pts.length - 1][0] - 0.02 || pts.some((p) => Math.abs(p[0] - x) < 0.02)) return
    const next = [...pts, [x, y] as Point].sort((a, b) => a[0] - b[0])
    drag.current = next.findIndex((p) => p[0] === x)
    set(next)
  }
  const drop = (i: number) => i > 0 && i < pts.length - 1 && set(pts.filter((_, j) => j !== i))
  const f = spline(pts)
  const path = Array.from({ length: 101 }, (_, i) => `${i ? 'L' : 'M'}${i * 2},${200 - f(i / 100) * 200}`).join('')
  return (
    <div>
      <div className="mb-2 flex gap-1">
        {CHANNELS.map(([c, n, col]) => <button key={c} aria-pressed={c === ch} onClick={() => setCh(c)} className={`rounded px-2 py-0.5 ${c === ch ? 'bg-raised' : 'text-dim hover:text-ink'}`} style={c === ch ? { color: col } : undefined}>{n}</button>)}
        <button className="ml-auto text-dim hover:text-ink" onClick={() => set([[0, 0], [1, 1]])}>Reset curve</button>
      </div>
      <svg ref={svg} viewBox="0 0 200 200" className="aspect-[4/3] w-full touch-none overflow-visible rounded bg-raven" preserveAspectRatio="none"
        onPointerDown={down} onPointerMove={(e) => { if (drag.current !== null) place(drag.current, ...at(e)) }} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
        <path d="M50,0V200M100,0V200M150,0V200M0,50H200M0,100H200M0,150H200M0,200L200,0" stroke="#3a3a3a" fill="none" vectorEffect="non-scaling-stroke" />
        <path d={path} stroke={colour} strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />
        {pts.map((p, i) => (
          <ellipse key={i} cx={p[0] * 200} cy={200 - p[1] * 200} rx="3.6" ry="4.8" fill={colour} tabIndex={0} role="button" aria-label={`${i === 0 ? 'Black point' : i === pts.length - 1 ? 'White point' : 'Curve point'}, input ${Math.round(p[0] * 100)}, output ${Math.round(p[1] * 100)}`}
            onDoubleClick={() => drop(i)}
            onKeyDown={(e) => {
              const d: Record<string, Point> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, 0.01], ArrowDown: [0, -0.01] }
              if (d[e.key]) { e.preventDefault(); place(i, p[0] + d[e.key][0], p[1] + d[e.key][1]) }
              if (e.key === 'Delete' || e.key === 'Backspace') drop(i)
            }} />
        ))}
      </svg>
      <p className="mt-2 text-dim">Click to add a point, double-click to remove it. The two ends set the black point and white point.</p>
    </div>
  )
}

const Group = ({ title, changed, children, open }: { title: string; changed: boolean; children: ReactNode; open?: boolean }) => (
  <details open={open} className="group border-t border-line first:border-0">
    <summary className="flex cursor-pointer list-none items-center gap-2 py-3 font-semibold">
      <span className="text-dim transition-transform group-open:rotate-90" aria-hidden>›</span>{title}
      {changed && <span className="size-1.5 rounded-full bg-powder" role="img" aria-label="changed" />}
    </summary>
    <div className="pb-4">{children}</div>
  </details>
)

export default function Adjust({ config, onChange, onProposal, onClear, atProposal, clear, proposalName }: { proposalName: string; config: Config; onChange: (c: Config) => void; onProposal?: () => void; onClear: () => void; atProposal: boolean; clear: boolean }) {
  const [part, setPart] = useState<keyof Wheel>('saturation')
  const list = (cs: Control[]) => cs.map(({ key, ...c }) => <Slider key={key} {...c} reset={key === 'grain_size' ? 25 : 0} value={config[key]} onChange={(v) => onChange({ ...config, [key]: v })} />)
  const moved = (cs: Control[]) => cs.some((c) => c.key !== 'grain_size' && config[c.key] !== 0)
  const band = (n: BandName, v: number) => onChange({ ...config, hsl: { ...config.hsl, [n]: { ...config.hsl[n], [part]: v } } })
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        {onProposal && <button className="btn" disabled={atProposal} onClick={onProposal}>Reset to {proposalName}</button>}
        <button className="btn" disabled={clear} onClick={onClear}>Reset to original</button>
      </div>
      <Group title="Film simulation" open changed={config.film !== 'none'}>
        <select id="film" aria-label="Film simulation" className="field mb-2" value={config.film} onChange={(e) => onChange({ ...config, film: e.target.value })}><option value="none">None (as shot)</option>{FILMS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
        {config.film !== 'none' && <Slider label="Strength" min={0} max={100} reset={100} value={config.film_amount} onChange={(v) => onChange({ ...config, film_amount: v })} />}
      </Group>
      <Group title="Light" open changed={moved(LIGHT)}>{list(LIGHT)}</Group>
      <Group title="Colour" open changed={moved(COLOUR)}>{list(COLOUR)}</Group>
      <Group title="Colour grading" open changed={ZONES.some((z) => config.grading[z].saturation || config.grading[z].luminance)}>
        <div className="grid grid-cols-3 gap-3">
          {ZONES.map((z) => <WheelPad key={z} name={z} value={config.grading[z]} onChange={(v) => onChange({ ...config, grading: { ...config.grading, [z]: v } })} />)}
        </div>
        <Slider label="Balance" min={-100} max={100} value={config.grading.balance} onChange={(v) => onChange({ ...config, grading: { ...config.grading, balance: v } })} />
      </Group>
      <Group title="Curves" changed={CHANNELS.some(([c]) => JSON.stringify(config.curves[c].map((p) => p.map(Number))) !== '[[0,0],[1,1]]')}>
        <Curve curves={config.curves} onChange={(curves) => onChange({ ...config, curves })} />
      </Group>
      <Group title="Colour mixer" changed={BANDS.some(([n]) => config.hsl[n].hue || config.hsl[n].saturation || config.hsl[n].luminance)}>
        <div className="mb-2 flex gap-1">
          {(['hue', 'saturation', 'luminance'] as const).map((k) => <button key={k} aria-pressed={k === part} onClick={() => setPart(k)} className={`rounded px-2 py-0.5 capitalize ${k === part ? 'bg-raised' : 'text-dim hover:text-ink'}`}>{k}</button>)}
        </div>
        {BANDS.map(([n, c]) => <Slider key={n} label={n[0].toUpperCase() + n.slice(1)} min={-100} max={100} track={c} value={config.hsl[n][part]} onChange={(v) => band(n, v)} />)}
      </Group>
      <Group title="Detail" changed={moved(DETAIL)}>{list(DETAIL)}</Group>
      <Group title="Effects" changed={moved(EFFECTS)}>{list(EFFECTS)}</Group>
    </div>
  )
}
