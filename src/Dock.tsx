import { useState } from 'react'
import { Curve, Disk } from './Adjust'
import { BANDS, COLOUR, DETAIL, EFFECTS, LIGHT, MASK_CONTROLS, MASK_TYPES, newMask, ZONES, type Control } from './config'
import { GlowBar } from './Glow'
import Dial, { Names, type Knob } from './Dial'
import { IconButton } from './chrome'
import type { Brush } from './Masks'
import { Mark } from './pencil'
import type { Bins } from './Scope'
import type { Config, Mask, MaskKey, MaskType, Wheel } from './types'

export type Tool = 'Crop' | 'Remove' | 'Lens' | 'Looks' | 'References' | 'Light' | 'Colour' | 'Harmony' | 'Curve' | 'Masks' | 'Finish'
export const TOOLS: Tool[] = ['Looks', 'References', 'Crop', 'Light', 'Colour', 'Harmony', 'Curve', 'Masks', 'Remove', 'Lens', 'Finish']
const knob = (c: Control): Knob => ({ key: c.key, label: c.label, min: c.min, max: c.max, unit: c.step ?? 1, reset: c.key === 'grain_size' ? 25 : 0 })
const SETS = { Light: LIGHT.map(knob), Colour: COLOUR.map(knob), Finish: [...DETAIL, ...EFFECTS].map(knob) }
const PARTS: [keyof Wheel, string][] = [['hue', 'Hue'], ['saturation', 'Strength'], ['luminance', 'Brightness']]
const MASKS: Knob[] = MASK_CONTROLS.map((c) => ({ key: c.key, label: c.label, min: c.min, max: c.max, unit: c.step }))

/** Light, Colour and Finish: names over one ring, and for Colour the eight colours and the grading wheels as well. */
export function Tune({ tool, config, glowing, onGlow, onChange }: { glowing: boolean; onGlow: (v: boolean) => void; tool: 'Light' | 'Colour' | 'Finish'; config: Config; onChange: (c: Config) => void }) {
  const [now, setNow] = useState<Record<string, string>>({}), [band, setBand] = useState(0), [part, setPart] = useState<keyof Wheel>('saturation')
  const set = SETS[tool], at = now[tool] ?? set[0].key, pick = (k: string) => setNow({ ...now, [tool]: k }), mix = tool === 'Colour' && at === 'mix', wheels = tool === 'Colour' && at === 'wheels', b = BANDS[band][0], k = set.find((x) => x.key === at) ?? set[0]
  const lit = tool === 'Finish' && glowing, title = b[0].toUpperCase() + b.slice(1)
  return <>
    <Names list={set.map((x) => [x.key, x.label])} now={lit ? 'glow' : at} moved={(x) => config[x as 'exposure'] !== (x === 'grain_size' ? 25 : 0)} onPick={(k) => { onGlow(false); pick(k) }}>
      {tool === 'Finish' && <><hr /><button aria-pressed={lit} onClick={() => onGlow(true)}>Glow{config.glow.on && <i />}</button></>}
      {tool === 'Colour' && <><hr />{BANDS.map(([n, c], i) => <button key={n} className="dot" style={{ '--c': c } as object} aria-label={`${n[0].toUpperCase() + n.slice(1)} colours`} title={n[0].toUpperCase() + n.slice(1)} aria-pressed={mix && band === i} onClick={() => { setBand(i); pick('mix') }} />)}
        {mix && PARTS.map(([p, n]) => <button key={p} aria-pressed={p === part} onClick={() => setPart(p)}>{n}{config.hsl[b][p] !== 0 && <i />}</button>)}
        <hr /><button aria-pressed={wheels} onClick={() => pick('wheels')}>Wheels{ZONES.some((z) => config.grading[z].saturation || config.grading[z].luminance) && <i />}</button></>}
    </Names>
    {lit ? <GlowBar config={config} onChange={onChange} /> : wheels ? <div className="wheels">{ZONES.map((z) => <div key={z}><span className="capitalize">{z}</span><span className="block w-28"><Disk name={z} value={config.grading[z]} onChange={(v) => onChange({ ...config, grading: { ...config.grading, [z]: v } })} /></span></div>)}</div>
      : mix ? <Dial name={`${title} ${part} ring`} knob={{ key: b + part, label: title, min: -100, max: 100 }} value={config.hsl[b][part]} onChange={(v) => onChange({ ...config, hsl: { ...config.hsl, [b]: { ...config.hsl[b], [part]: v } } })} />
      : <Dial name={`${k.label} ring`} knob={k} value={config[k.key as 'exposure']} onChange={(v) => onChange({ ...config, [k.key]: v })} />}
  </>
}
export const CurveBar = ({ config, bins, onChange }: { config: Config; bins?: Bins; onChange: (c: Config) => void }) => <Curve bar curves={config.curves} bins={bins} onChange={(curves) => onChange({ ...config, curves })} />

const SHAPE: Record<MaskType, string> = { object: 'M12 4c4 0 6 3 5.500 6.500S15 19 12 19s-5-4-5.500-8.500S8 4 12 4z', brush: 'M5 17c4 1 5-1 5-3s3-3 4-1M12 11l6-7 2 2-7 6', shape: 'M6 14c-3-5 3-9 8-8s7 6 3 9-6-1-8 2M9 17l-3 2', linear: 'M4 6h16M4 10h16M4 14h16M4 18h16', radial: 'M12 6c5 0 8 2.500 8 6s-3 6-8 6-8-2.500-8-6 3-6 8-6z', brightness: 'M12 5a7 7 0 1 0 0 14zM12 5a7 7 0 0 1 0 14', colour: 'M12 4c3 4 5 6.500 5 9.500a5 5 0 0 1-10 0C7 10.500 9 8 12 4z' }
/** The layers of masks, the kinds to add, and the ring for the one that is chosen. */
export function MaskBar({ masks, selected, brush, onBrush, onDelete, onSelect, onChange, onAdd, onTurn }: { masks: Mask[]; selected: string | null; brush: Brush; onBrush: (b: Brush) => void; onDelete: (id: string) => void; onSelect: (id: string) => void; onChange: (m: Mask[]) => void; onAdd: (m: Mask) => void; onTurn: () => void }) {
  const [now, setNow] = useState<string>('exposure'), m = masks.find((x) => x.id === selected), k = MASKS.find((x) => x.key === now)!
  const painting = !!m && !brush.edit && (m.type === 'brush' || brush.on)
  // On the other kinds of mask the brush refines what they select; a second tap puts it down.
  const paint = (erase: boolean) => onBrush({ ...brush, on: m!.type === 'brush' ? false : !(painting && brush.erase === erase), erase: painting && brush.erase === erase && m!.type !== 'brush' ? false : erase, snap: brush.snap && !erase, edit: false, take: false })
  return <>
    <div className="chips">
      {masks.map((x) => <button key={x.id} className={`chip ${x.on ? '' : 'line-through'}`} aria-label={`Mask ${x.name}`} aria-pressed={x.id === selected} onClick={() => onSelect(x.id)}><span><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={SHAPE[x.type]} /></svg>{x.id === selected && <Mark />}</span>{x.name}</button>)}
      <span className={masks.length ? 'ml-3' : ''}>{masks.length ? 'Add' : 'Mask one part of the photo'}</span>
      {MASK_TYPES.map(([t, n, d]) => <button key={t} className="kind" title={d} disabled={masks.length >= 16} onClick={() => onAdd(newMask(t, masks.filter((x) => x.type === t).length + 1))}>{n}</button>)}
    </div>
    {m && <div className="maskrow" role="group" aria-label={`Change ${m.name}`}>
      <button className="btn" aria-pressed={painting && !brush.erase} onClick={() => paint(false)}>Paint</button>
      <button className="btn" aria-pressed={painting && brush.erase} onClick={() => paint(true)}>Erase</button>
      {painting ? <input type="range" className="range" aria-label="Brush size" title="Brush size" min={1} max={40} value={Math.round(brush.size * 100)} onChange={(e) => onBrush({ ...brush, size: Number(e.target.value) / 100 })} /> : <span className="flex-1" />}
      <button className="quiet" disabled={!m.strokes.length} title="Remove everything drawn on this mask and keep its edit" onClick={() => onChange(masks.map((x) => (x.id === m.id ? { ...x, strokes: [] } : x)))}>Clear</button>
      <IconButton icon="bin" label={`Delete mask ${m.name}`} onClick={() => onDelete(m.id)} />
    </div>}
    {m ? <><Names list={MASKS.map((x) => [x.key, x.label])} now={now} moved={(x) => !!m.adjust[x as MaskKey]} onPick={setNow} />
      <Dial name={`Mask ${k.label.toLowerCase()} ring`} knob={k} value={m.adjust[now as MaskKey] ?? 0} onChange={(v) => { onTurn(); onChange(masks.map((x) => (x.id === m.id ? { ...x, adjust: { ...x.adjust, [now]: v } } : x))) }} /></>
      : <p className="grid h-[100px] place-items-center px-4 text-center text-dim">{masks.length ? 'Choose a mask to change what is inside it.' : 'Object finds a whole thing with one click. The others you paint, draw or drag.'}</p>}
  </>
}
