import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { BANDS, CHANNELS, COLOUR, DETAIL, EFFECTS, LIGHT, ZONES, neutral, spline, type Control } from './config'
import { FILMS } from './recipeData'
import { GlowPanel, glowMoved, type GlowTools } from './Glow'
import { curves as heights, type Bins } from './Scope'
import type { BandName, Channel, Config, Point, Wheel } from './types'

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** Slider background: the hairline track with a powder fill from the resting point to the value, and a tick where it rests. */
function fader(value: number, min: number, max: number, reset: number) {
  const at = (v: number) => `calc(7px + (100% - 14px) * ${(v - min) / (max - min)})`, a = at(Math.min(value, reset)), b = at(Math.max(value, reset))
  return `linear-gradient(90deg, #5a5a5a ${a}, var(--color-powder) ${a}, var(--color-powder) ${b}, #5a5a5a ${b})`
}

export function Slider({ label, value, min, max, step = 1, reset = 0, track, onChange }: { label: string; value: number; min: number; max: number; step?: number; reset?: number; track?: string; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => { const v = Number(draft); if (draft !== null && draft.trim() !== '' && Number.isFinite(v)) onChange(clamp(v, min, max)); setDraft(null) }
  const moved = value !== reset, rest = (reset - min) / (max - min)
  return (
    <div className="grid grid-cols-[1fr_3.6rem] items-center" onDoubleClick={() => onChange(reset)} title="Double-click to reset">
      <span className={moved ? '' : 'text-dim'}>{label}</span>
      <input aria-label={`${label} value`} inputMode="decimal" className={`num w-full rounded-md bg-transparent px-1 text-right hover:bg-raised focus:bg-raised ${moved ? '' : 'text-dim'}`} value={draft ?? (step < 1 ? value.toFixed(2) : Math.round(value))}
        onDoubleClick={(e) => e.stopPropagation()} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
      <span className="relative col-span-2 block h-6">
        {rest > 0 && rest < 1 && <span aria-hidden className="absolute top-1.5 h-3 w-px bg-[#6a6a6a]" style={{ left: `calc(7px + (100% - 14px) * ${rest})` }} />}
        <input type="range" aria-label={label} className={`range absolute inset-0 ${track ? 'tinted' : ''}`} style={{ '--track': track ?? fader(value, min, max, reset) } as object} {...{ min, max, step, value }} onChange={(e) => onChange(Number(e.target.value))} />
      </span>
    </div>
  )
}

export function Disk({ name, value, onChange }: { name: string; value: Wheel; onChange: (v: Wheel) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const a = (value.hue * Math.PI) / 180, r = value.saturation * 0.41, x = 50 + Math.sin(a) * r, y = 50 - Math.cos(a) * r
  const move = (e: PointerEvent) => {
    if (e.type === 'pointermove' && !e.buttons) return
    const b = ref.current!.getBoundingClientRect()
    const dx = (e.clientX - b.left) / b.width - 0.5, dy = (e.clientY - b.top) / b.height - 0.5
    onChange({ ...value, hue: Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360), saturation: Math.round(clamp((Math.hypot(dx, dy) / 0.41) * 100, 0, 100)) })
  }
  const key = (e: KeyboardEvent) => {
    const d: Record<string, Partial<Wheel>> = { ArrowLeft: { hue: (value.hue + 355) % 360 }, ArrowRight: { hue: (value.hue + 5) % 360 }, ArrowUp: { saturation: clamp(value.saturation + 3, 0, 100) }, ArrowDown: { saturation: clamp(value.saturation - 3, 0, 100) } }
    if (d[e.key]) { e.preventDefault(); onChange({ ...value, ...d[e.key] }) }
  }
  const tint = `hsl(${value.hue} 75% 62%)`
  return (
      <div ref={ref} tabIndex={0} role="slider" aria-label={`${name} colour. Left and right change hue, up and down change strength.`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value.saturation} aria-valuetext={`hue ${value.hue}, strength ${value.saturation}`}
        className="relative aspect-square w-full cursor-crosshair touch-none rounded-full"
        style={{ background: 'conic-gradient(#d5504d,#cfc34a,#4fb95a,#4bbcbc,#4d6fd6,#c553c0,#d5504d)' }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e) }} onPointerMove={move} onKeyDown={key} onDoubleClick={() => onChange({ ...value, hue: 0, saturation: 0 })}>
        <span className="pointer-events-none absolute inset-[5%] rounded-full bg-[#191919]" />
        <span className="pointer-events-none absolute inset-[5%] rounded-full opacity-35" style={{ background: 'radial-gradient(circle closest-side,#191919 8%,transparent 130%),conic-gradient(#d5504d,#cfc34a,#4fb95a,#4bbcbc,#4d6fd6,#c553c0,#d5504d)' }} />
        <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
          <path d="M50 9V91M9 50H91" stroke="#fff" strokeOpacity="0.16" strokeWidth="0.600" /><circle cx="50" cy="50" r="20.500" fill="none" stroke="#fff" strokeOpacity="0.16" strokeWidth="0.600" />
          {value.saturation > 0 && <line x1="50" y1="50" x2={x} y2={y} stroke={tint} strokeWidth="1.200" />}
          <circle cx={x} cy={y} r="4.200" fill={value.saturation ? tint : '#191919'} stroke="#fff" strokeWidth="1.300" />
        </svg>
      </div>
  )
}

/** A trackball with its numbers beside it. */
function WheelPad({ name, value, onChange }: { name: string; value: Wheel; onChange: (v: Wheel) => void }) {
  const title = name[0].toUpperCase() + name.slice(1)
  const row = (n: string, k: 'hue' | 'saturation' | 'luminance', min: number, max: number, track?: string) => (
    <label className="grid grid-cols-[4.300rem_1fr_1.900rem] items-center gap-2"><span className={`narrow ${value[k] ? '' : 'text-dim'}`}>{n}</span>
      <input type="range" aria-label={`${name} ${n.toLowerCase()}`} title="Double-click to reset" className={`range ${track ? 'tinted' : ''}`} style={{ '--track': track ?? fader(value[k], min, max, 0) } as object} min={min} max={max} value={value[k]} onChange={(e) => onChange({ ...value, [k]: Number(e.target.value) })} onDoubleClick={() => onChange({ ...value, [k]: 0 })} />
      <span className={`num text-right ${value[k] ? '' : 'text-dim'}`}>{Math.round(value[k])}</span></label>
  )
  return (
    <div className="grid grid-cols-[104px_1fr] items-center gap-4">
      <Disk name={name} value={value} onChange={onChange} />
      <div className="min-w-0">
        <h4 className="mb-1 font-semibold">{title}</h4>
        {row('Hue', 'hue', 0, 359, 'linear-gradient(90deg,#d5504d,#cfc34a,#4fb95a,#4bbcbc,#4d6fd6,#c553c0,#d5504d)')}
        {row('Strength', 'saturation', 0, 100)}
        {row('Brightness', 'luminance', -100, 100)}
      </div>
    </div>
  )
}

export function Curve({ curves, bins, bar, onChange }: { bar?: boolean; curves: Config['curves']; bins?: Bins; onChange: (c: Config['curves']) => void }) {
  const [ch, setCh] = useState<Channel>('rgb'), [held, setHeld] = useState<number | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<number | null>(null)
  const pts = curves[ch], colour = CHANNELS.find((c) => c[0] === ch)![2]
  const set = (p: Point[]) => onChange({ ...curves, [ch]: p })
  const back = useMemo(() => {
    if (!bins) return ''
    const h = heights(bins), b = ch === 'rgb' ? h[0].map((v, i) => Math.max(v, h[1][i], h[2][i])) : h[{ red: 0, green: 1, blue: 2 }[ch]]
    return `M0,200${Array.from(b, (v, i) => `L${((i / 255) * 200).toFixed(1)},${(200 - v * 170).toFixed(1)}`).join('')}L200,200Z`
  }, [bins, ch])
  const place = (i: number, x: number, y: number) => {
    const lo = i ? pts[i - 1][0] + 0.02 : 0, hi = i < pts.length - 1 ? pts[i + 1][0] - 0.02 : 1
    set(pts.map((p, j) => (j === i ? [clamp(x, lo, hi), clamp(y, 0, 1)] : p)))
  }
  const at = (e: PointerEvent): Point => { const b = svg.current!.getBoundingClientRect(); return [clamp((e.clientX - b.left) / b.width, 0, 1), clamp(1 - (e.clientY - b.top) / b.height, 0, 1)] }
  const down = (e: PointerEvent) => {
    const [x, y] = at(e)
    svg.current!.setPointerCapture(e.pointerId)
    const near = pts.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < 0.06)
    if (near >= 0) { drag.current = near; setHeld(near); return }
    if (pts.length >= 16 || x <= pts[0][0] + 0.02 || x >= pts[pts.length - 1][0] - 0.02 || pts.some((p) => Math.abs(p[0] - x) < 0.02)) return
    const next = [...pts, [x, y] as Point].sort((a, b) => a[0] - b[0])
    drag.current = next.findIndex((p) => p[0] === x)
    setHeld(drag.current)
    set(next)
  }
  const up = () => { drag.current = null; setHeld(null) }
  const drop = (i: number) => i > 0 && i < pts.length - 1 && set(pts.filter((_, j) => j !== i))
  const f = spline(pts), h = held !== null ? pts[held] : null
  const path = Array.from({ length: 101 }, (_, i) => `${i ? 'L' : 'M'}${i * 2},${200 - f(i / 100) * 200}`).join('')
  return (
    <div className={bar ? 'curvebar grid grid-cols-[auto_1fr_auto] items-center gap-4' : ''}>
      <div className={`seg ${bar ? 'flex-col [&>button]:!py-[3px] [&>button]:text-left' : 'mb-2'}`} role="group" aria-label="Channel">
        {CHANNELS.map(([c, n, col]) => <button key={c} aria-pressed={c === ch} onClick={() => { setCh(c); up() }} style={c === ch ? { color: col } : undefined}>{n}</button>)}
        {!bar && <button className="ml-auto" onClick={() => set([[0, 0], [1, 1]])}>Reset curve</button>}
      </div>
      <div className="relative">
        <svg ref={svg} viewBox="0 0 200 200" className={`w-full cursor-crosshair touch-none overflow-visible ${bar ? 'h-[122px]' : 'aspect-[4/3]'}`} preserveAspectRatio="none"
          onPointerDown={down} onPointerMove={(e) => { if (drag.current !== null) place(drag.current, ...at(e)) }} onPointerUp={up} onPointerCancel={up}>
          {back && <path d={back} fill={ch === 'rgb' ? '#8a8a8a' : colour} opacity="0.2" />}
          <path d="M50,0V200M100,0V200M150,0V200M0,50H200M0,100H200M0,150H200M0,200L200,0" stroke="#363636" fill="none" vectorEffect="non-scaling-stroke" />
          {h && <path d={`M${h[0] * 200},200V${200 - h[1] * 200}H0`} stroke="#8a8a8a" strokeDasharray="3 3" fill="none" vectorEffect="non-scaling-stroke" />}
          <path d={path} stroke={colour} strokeWidth="1.800" fill="none" vectorEffect="non-scaling-stroke" />
          {pts.map((p, i) => (
            <ellipse key={i} cx={p[0] * 200} cy={200 - p[1] * 200} rx={bar ? 1.4 : 3} ry={bar ? 6 : 4} fill={i === held ? colour : 'var(--color-raven)'} stroke={colour} strokeWidth="1.800" vectorEffect="non-scaling-stroke" tabIndex={0} role="button" aria-label={`${i === 0 ? 'Black point' : i === pts.length - 1 ? 'White point' : 'Curve point'}, input ${Math.round(p[0] * 100)}, output ${Math.round(p[1] * 100)}`}
              onDoubleClick={() => drop(i)}
              onKeyDown={(e) => {
                const d: Record<string, Point> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, 0.01], ArrowDown: [0, -0.01] }
                if (d[e.key]) { e.preventDefault(); place(i, p[0] + d[e.key][0], p[1] + d[e.key][1]) }
                if (e.key === 'Delete' || e.key === 'Backspace') drop(i)
              }} />
          ))}
        </svg>
        {h && <span className="narrow num pointer-events-none absolute top-2 left-2 rounded-[3px] bg-black/65 px-1.5 py-0.5">In {Math.round(h[0] * 100)}, out {Math.round(h[1] * 100)}</span>}
      </div>
      {bar && <button className="narrow font-medium text-dim hover:text-ink" onClick={() => set([[0, 0], [1, 1]])}>Reset</button>}
      <p className={bar ? 'sr-only' : 'mt-2 text-dim'}>Click to add a point, double-click to remove it. The two ends set the black point and white point.</p>
    </div>
  )
}

const Group = ({ title, changed, children, open, onReset }: { title: string; changed: boolean; children: ReactNode; open?: boolean; onReset: () => void }) => (
  <section className="relative">
    <details open={open} className="fold group">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-2.5 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 10 10" width="10" height="10" className="text-dim transition-transform group-open:rotate-90" aria-hidden><path d="M3 1.500 7 5 3 8.500" fill="none" stroke="currentColor" strokeWidth="1.500" /></svg>{title}
      </summary>
      <div className="pb-4">{children}</div>
    </details>
    {changed && <button className="narrow absolute top-2.5 right-0 px-1 py-0.5 text-dim hover:text-ink" aria-label={`Reset ${title.toLowerCase()}`} onClick={onReset}>Reset</button>}
  </section>
)

/** The colours each mixer slider moves through, so the track shows where a drag will go. */
function mixTrack(i: number, part: keyof Wheel) {
  const c = BANDS[i][1], near = (d: number) => BANDS[(i + d + BANDS.length) % BANDS.length][1]
  return part === 'hue' ? `linear-gradient(90deg,${near(-1)},${c},${near(1)})` : part === 'saturation' ? `linear-gradient(90deg,#6a6a6a,${c})` : `linear-gradient(90deg,#161616,${c},#f0f0f0)`
}

export default function Adjust({ config, bins, onChange, onProposal, onClear, atProposal, clear, proposalName, glow }: { glow: GlowTools; proposalName: string; config: Config; bins?: Bins; onChange: (c: Config) => void; onProposal?: () => void; onClear: () => void; atProposal: boolean; clear: boolean }) {
  const [part, setPart] = useState<keyof Wheel>('saturation'), [blank] = useState(neutral), [lit] = useState(config.glow.on), wide = false
  const list = (cs: Control[]) => cs.map(({ key, ...c }) => <Slider key={key} {...c} reset={key === 'grain_size' ? 25 : 0} value={config[key]} onChange={(v) => onChange({ ...config, [key]: v })} />)
  const moved = (cs: Control[]) => cs.some((c) => c.key !== 'grain_size' && config[c.key] !== 0)
  const back = (cs: Control[]) => () => onChange({ ...config, ...Object.fromEntries(cs.map((c) => [c.key, blank[c.key]])) })
  const band = (n: BandName, v: number) => onChange({ ...config, hsl: { ...config.hsl, [n]: { ...config.hsl[n], [part]: v } } })
  return (
    <div>
      <h2 className="mb-3 text-[26px] leading-tight font-medium">All controls</h2>
      <div className="mb-2 flex flex-wrap gap-2">
        {onProposal && <button className="btn" disabled={atProposal} onClick={onProposal}>Reset to {proposalName}</button>}
        <button className="btn" disabled={clear} onClick={onClear}>Reset to original</button>
      </div>
      <div>
        <div>
        <Group title="Light" open changed={moved(LIGHT)} onReset={back(LIGHT)}>{list(LIGHT)}</Group>
        <Group title="Colour" open changed={moved(COLOUR)} onReset={back(COLOUR)}>{list(COLOUR)}</Group>
        <Group title="Film simulation" open changed={config.film !== 'none'} onReset={() => onChange({ ...config, film: 'none', film_amount: 100 })}>
          <select id="film" aria-label="Film simulation" className="field mb-2" value={config.film} onChange={(e) => onChange({ ...config, film: e.target.value })}><option value="none">None (as shot)</option>{FILMS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
          {config.film !== 'none' && <Slider label="Strength" min={0} max={100} reset={100} value={config.film_amount} onChange={(v) => onChange({ ...config, film_amount: v })} />}
        </Group>
        </div>
        <div>
        <Group title="Colour grading" open changed={ZONES.some((z) => config.grading[z].saturation || config.grading[z].luminance) || !!config.grading.balance} onReset={() => onChange({ ...config, grading: blank.grading })}>
          <div className="grid gap-4">
            {ZONES.map((z) => <WheelPad key={z} name={z} value={config.grading[z]} onChange={(v) => onChange({ ...config, grading: { ...config.grading, [z]: v } })} />)}
          </div>
          <div className="mt-3"><Slider label="Balance" min={-100} max={100} value={config.grading.balance} onChange={(v) => onChange({ ...config, grading: { ...config.grading, balance: v } })} /></div>
        </Group>
        </div>
        <div>
        <Group title="Curves" open={wide} changed={CHANNELS.some(([c]) => JSON.stringify(config.curves[c].map((p) => p.map(Number))) !== '[[0,0],[1,1]]')} onReset={() => onChange({ ...config, curves: blank.curves })}>
          <Curve curves={config.curves} bins={bins} onChange={(curves) => onChange({ ...config, curves })} />
        </Group>
        <Group title="Colour mixer" open={wide} changed={BANDS.some(([n]) => config.hsl[n].hue || config.hsl[n].saturation || config.hsl[n].luminance)} onReset={() => onChange({ ...config, hsl: blank.hsl })}>
          <div className="seg mb-2">
            {(['hue', 'saturation', 'luminance'] as const).map((k) => <button key={k} aria-pressed={k === part} onClick={() => setPart(k)} className="capitalize">{k}</button>)}
          </div>
          {BANDS.map(([n], i) => <Slider key={n} label={n[0].toUpperCase() + n.slice(1)} min={-100} max={100} track={mixTrack(i, part)} value={config.hsl[n][part]} onChange={(v) => band(n, v)} />)}
        </Group>
        </div>
        <div>
        <Group title="Detail" open={wide} changed={moved(DETAIL)} onReset={back(DETAIL)}>{list(DETAIL)}</Group>
        <Group title="Effects" open={lit} changed={moved(EFFECTS) || glowMoved(config.glow)} onReset={() => onChange({ ...config, vignette: 0, grain: 0, grain_size: blank.grain_size, glow: blank.glow })}>{list(EFFECTS)}<GlowPanel config={config} tools={glow} onChange={onChange} /></Group>
        </div>
      </div>
    </div>
  )
}
