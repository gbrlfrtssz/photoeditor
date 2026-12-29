import { useEffect, useState } from 'react'
import { Slider } from './Adjust'
import { GLOW_MAIN, GLOW_MORE, GLOWS, glowOff, glowSet, glowTrack } from './config'
import Dial, { Names } from './Dial'
import { Frame } from './Looks'
import type { Config, Glow, GlowMode, GlowSet } from './types'

/** What the glow controls need from the page around them. */
export interface GlowTools { photo: string; bare: boolean; onBare: (v: boolean) => void; comparing: boolean; onCompare: () => void; onMasks?: () => void }
export const glowMoved = (g: Glow) => JSON.stringify(g) !== JSON.stringify(glowOff())
const put = (c: Config, v: Partial<Glow>): Config => ({ ...c, glow: { ...c.glow, ...v } })
/** Moving a slider or choosing a kind turns the glow on: nobody does that to change nothing. */
const tune = (c: Config, key: keyof GlowSet, v: number) => put(c, { on: true, [c.glow.mode]: { ...c.glow[c.glow.mode], [key]: v } })

const Toggle = ({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) => <button role="switch" aria-checked={on} aria-label="Glow" className="switch" onClick={() => onChange(!on)}><span /></button>

/** The three kinds, each shown on this photo and a little stronger than its default, so the difference can be seen this small. */
function Kinds({ config, photo, onChange }: { config: Config; photo: string; onChange: (c: Config) => void }) {
  const base = JSON.stringify({ ...config, glow: 0, masks: 0 }), [shown, setShown] = useState(base)
  useEffect(() => { const t = setTimeout(() => setShown(base), 700); return () => clearTimeout(t) }, [base])
  const look = (m: GlowMode) => (): Config => ({ ...(JSON.parse(shown) as Config), masks: [], glow: { ...glowOff(), on: true, mode: m, [m]: { ...glowSet(m), amount: 85 } } })
  return <div className="kinds" role="group" aria-label="Kind of glow">{GLOWS.map(([m, n, d]) => { const now = config.glow.on && config.glow.mode === m
    return <button key={m} aria-pressed={now} title={d} onClick={() => onChange(put(config, { on: true, mode: m }))}><Frame photo={photo} id={`glow-${m}-${shown}`} config={look(m)} on={now} /><span>{n}</span></button> })}</div>
}

/** The whole tool, in the Effects panel. */
export function GlowPanel({ config, tools, onChange }: { config: Config; tools: GlowTools; onChange: (c: Config) => void }) {
  const g = config.glow, set = g[g.mode], rest = glowSet(g.mode)
  const slider = (x: { key: keyof GlowSet; label: string; min: number; max: number }) => <Slider key={x.key} label={x.label} min={x.min} max={x.max} reset={rest[x.key]} track={x.key === 'warmth' ? glowTrack(g.mode) : undefined} value={set[x.key]} onChange={(v) => onChange(tune(config, x.key, v))} />
  const masked = config.masks.filter((m) => m.adjust.glow), none = g.where === 'masks' && !masked.some((m) => m.on && m.adjust.glow! > 0)
  return (
    <section aria-label="Glow" className="mt-4 border-t border-line pt-4">
      <div className="mb-3 flex items-center gap-3"><h4 className="font-semibold">Glow</h4><Toggle on={g.on} onChange={(on) => onChange(put(config, { on }))} />{glowMoved(g) && <button className="narrow px-1 py-0.5 text-dim hover:text-ink" aria-label="Reset glow" onClick={() => onChange({ ...config, glow: glowOff() })}>Reset</button>}</div>
      <Kinds config={config} photo={tools.photo} onChange={onChange} />
      {g.on && <>
        <p className="mt-2 mb-3 text-dim">{GLOWS.find((x) => x[0] === g.mode)![2]}</p>
        {GLOW_MAIN.map(slider)}
        <details className="fold group/more mt-1"><summary className="flex cursor-pointer list-none items-center gap-2 py-2 font-medium [&::-webkit-details-marker]:hidden"><svg viewBox="0 0 10 10" width="10" height="10" className="text-dim transition-transform group-open/more:rotate-90" aria-hidden><path d="M3 1.500 7 5 3 8.500" fill="none" stroke="currentColor" strokeWidth="1.500" /></svg>Advanced</summary><div>{GLOW_MORE.map(slider)}</div></details>
        {tools.onMasks && <><h5 className="mt-3 mb-1 font-semibold">Where it shows</h5>
        <div className="seg" role="group" aria-label="Where the glow shows"><button aria-pressed={g.where === 'all'} onClick={() => onChange(put(config, { where: 'all' }))}>Whole photo</button><button aria-pressed={g.where === 'masks'} onClick={() => onChange(put(config, { where: 'masks' }))}>Only in masks</button></div>
        {none && <p role="status" className="mt-2 text-dim">{config.masks.length ? 'Nothing glows yet. Raise a mask below.' : 'Nothing glows yet. Add a mask, then raise its Glow.'}</p>}
        {config.masks.length > 0 && <div className="mt-2">{config.masks.map((m) => <Slider key={m.id} label={m.name} min={-100} max={100} value={m.adjust.glow ?? 0} onChange={(v) => onChange({ ...config, masks: config.masks.map((x) => (x.id === m.id ? { ...x, adjust: { ...x.adjust, glow: v } } : x)) })} />)}<p className="narrow text-dim">Above 0 adds glow in that mask, and −100 keeps it out.</p></div>}</>}
        {masked.some((m) => m.adjust.glow! > 0) && <label className="mt-2 flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={g.spill} onChange={(e) => onChange(put(config, { spill: e.target.checked }))} />Let light spill past the mask</label>}
        <div className="mt-3 flex flex-wrap gap-2">
          {tools.onMasks && <button className="btn" onClick={tools.onMasks}>{config.masks.length ? 'Mask tools' : 'Add a mask'}</button>}
          <button className="btn" aria-pressed={tools.comparing} onClick={tools.onCompare}>Before and after</button>
          <button className="btn touch-none select-none" aria-pressed={tools.bare} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); tools.onBare(true) }} onPointerUp={() => tools.onBare(false)} onPointerCancel={() => tools.onBare(false)} onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') tools.onBare(true) }} onKeyUp={() => tools.onBare(false)} onBlur={() => tools.onBare(false)}>Hold to hide the glow</button>
        </div>
      </>}
    </section>
  )
}

/** The same tool under the photo: the switch and the kinds in one row, the names over the ring. */
export function GlowBar({ config, onChange }: { config: Config; onChange: (c: Config) => void }) {
  const [now, setNow] = useState<keyof GlowSet>('amount'), g = config.glow, set = g[g.mode], rest = glowSet(g.mode), all = [...GLOW_MAIN, ...GLOW_MORE], k = all.find((x) => x.key === now)!
  return <>
    <div className="glowrow"><Toggle on={g.on} onChange={(on) => onChange(put(config, { on }))} /><div className="seg !flex-nowrap" role="group" aria-label="Kind of glow">{GLOWS.map(([m, n, d]) => <button key={m} title={d} aria-pressed={g.on && g.mode === m} onClick={() => onChange(put(config, { on: true, mode: m }))}>{n}</button>)}</div></div>
    <Names list={all.map((x) => [x.key, x.key === 'protect' ? 'Protection' : x.label])} now={now} moved={(x) => set[x as keyof GlowSet] !== rest[x as keyof GlowSet]} onPick={(x) => setNow(x as keyof GlowSet)} />
    <Dial name={`Glow ${k.label.toLowerCase()} ring`} knob={{ key: g.mode + k.key, label: k.label, min: k.min, max: k.max, reset: rest[k.key] }} value={set[k.key]} onChange={(v) => onChange(tune(config, k.key, v))} />
  </>
}
