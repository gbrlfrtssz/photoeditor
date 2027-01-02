import { useEffect, useRef, useState } from 'react'
import { neutral, same } from './config'
import { run } from './engineClient'
import { readExif, withExif } from './exif'
import { isHeic, isRaw, openHeic, pictureOf } from './files'
import { patches, type Spot } from './erase'
import { changes, noLens, plainGeo, type Geo } from './geo'
import { developRaf, sizeInExif } from './raw'
import { refilm } from './RawSwitch'
import { Mark } from './pencil'
import { engine } from './thumbs'
import type { Analysis, Config, Direction } from './types'

/** Everything that belongs to one photo while another one is open. Edits are kept as they fit the camera's own picture. */
export interface Work { analysis: Analysis | null; directions: Direction[]; refId: string | null; active: string; edits: Record<string, Config>; maskId: string | null; jpeg: boolean; geo: Geo; spots: Spot[] }
export interface Shot { id: string; name: string; file: File; film: string | null; small: Blob; url: string; work: Work }
export const MAX_SHOTS = 40
export const freshWork = (): Work => ({ analysis: null, directions: [], refId: null, active: 'own', edits: {}, maskId: null, jpeg: false, geo: plainGeo(), spots: [] })
/** A camera already corrected the JPEG inside its RAW, so the lens is only for the RAW. */
export const geoFor = (g: Geo, raw: boolean, developed: boolean): Geo => (raw && !developed && g.lens.on ? { ...g, lens: { ...noLens(), name: g.lens.name } } : g)

export async function shotFrom(given: File): Promise<Shot> {
  const file = isHeic(given) ? await openHeic(given) : given, pic = await pictureOf(file), { film } = await readExif(pic), { blob } = await run<{ blob: Blob }>('look', { file: pic, config: null, size: 480 })
  return { id: crypto.randomUUID(), name: file.name || 'photo.png', file, film, small: blob, url: URL.createObjectURL(blob), work: freshWork() }
}
const configOf = (w: Work) => w.edits[w.active]

/** Develops one photo of the roll at full size, whether or not it was ever opened. */
export async function finishShot(s: Shot, type: string, quality: number): Promise<{ data: Blob; camera: boolean }> {
  const raf = isRaw(s.file), pic = await pictureOf(s.file), { segment } = await readExif(pic)
  const go = (raw: boolean, from: object, move: Transferable[] = []) => run<{ blob: Blob; width: number; height: number } | null>('finish', { ...from, raw, config: (raw ? configOf({ ...s.work, edits: refilm(s.work.edits, s.film, null) }) : configOf(s.work)) ?? neutral(), geo: geoFor(s.work.geo, raf, raw), spots: patches(s.work.spots, raw ? 'raw' : 'jpeg'), type, quality }, move)
  const want = raf && !s.work.jpeg
  let raw = want
  let r = await go(raw, { id: s.id })
  if (!r && raw) try { const { data, width, height } = await developRaf(s.file, pic, () => {}).done; r = await go(true, { scene: { data, width, height } }, [data.buffer]) } catch { raw = false }
  r ??= await go(false, { file: pic })
  return { camera: want && !raw, data: type === 'image/jpeg' ? withExif(r!.blob, sizeInExif(segment, r!.width, r!.height)) : r!.blob }
}

/** The photo with its own edit on it, redrawn once the edit has been still for a moment. */
function Picture({ shot, config, geo }: { shot: Shot; config?: Config; geo: Geo }) {
  const frame = geo.lens.on ? { ...geo, lens: noLens() } : geo, plain = (!config || same(config, neutral())) && !changes(frame, 'crop'), key = plain ? '' : JSON.stringify([config, frame]), [src, setSrc] = useState({ key: '', url: shot.url })
  useEffect(() => {
    if (!key) return setSrc({ key: '', url: shot.url })
    let gone = false
    const t = setTimeout(async () => {
      while (engine.drawing && !gone) await new Promise((r) => setTimeout(r, 60))
      if (gone) return
      try { const { blob } = await run<{ blob: Blob }>('look', { file: shot.small, config: { ...(config ?? neutral()), grain: 0 }, size: 300, geo: frame }); if (!gone) setSrc({ key, url: URL.createObjectURL(blob) }) } catch { /* the last picture stays */ }
    }, 350)
    return () => { gone = true; clearTimeout(t) }
  }, [key, shot.url])
  useEffect(() => () => { if (src.key) URL.revokeObjectURL(src.url) }, [src])
  return <img src={src.url} alt="" draggable={false} className="size-full object-cover" />
}

export default function Roll({ shots, open, opening, live, liveGeo, marked = [], exported = [], adding, applied = 0, canApply, saved, onOpen, onMark, onRemove, onAdd, onApply, onUndo }: {
  shots: Shot[]; open: string; opening: string; live?: Config; liveGeo?: Geo; marked?: string[]; exported?: string[]; adding?: { done: number; of: number } | null; applied?: number; canApply?: boolean; saved?: boolean
  onOpen: (id: string) => void; onMark?: (ids: string[]) => void; onRemove?: (ids: string[]) => void; onAdd: () => void; onApply?: () => void; onUndo?: () => void
}) {
  const rail = useRef<HTMLUListElement>(null), from = useRef(open)
  useEffect(() => { rail.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [open, shots.length])
  const mark = onMark ?? (() => {}), toggle = (id: string) => { from.current = id; mark(marked.includes(id) ? marked.filter((x) => x !== id) : [...marked, id]) }
  const others = marked.length ? marked.filter((x) => x !== open).length : shots.length - 1
  return (
    <section aria-label="Your photos" className="roll">
      <ul ref={rail}>
        {shots.map((s, i) => {
          const on = marked.includes(s.id), here = s.id === (opening || open)
          return (
            <li key={s.id} className="group">
              <button aria-current={here} aria-label={`Photo ${i + 1}, ${s.name}`} title={s.name} className={`block size-full overflow-hidden transition-opacity ${here || on ? '' : 'opacity-60 hover:opacity-100'}`}
                onClick={(e) => { if (onMark && e.shiftKey) { const a = shots.findIndex((x) => x.id === from.current), [p, q] = a < i ? [a, i] : [i, a]; mark([...new Set([...marked, ...shots.slice(Math.max(0, p), q + 1).map((x) => x.id)])]) } else if (onMark && (e.ctrlKey || e.metaKey)) toggle(s.id); else { from.current = s.id; onOpen(s.id) } }}>
                <Picture shot={s} config={s.id === open && onApply ? live : configOf(s.work)} geo={s.id === open && liveGeo ? liveGeo : s.work.geo} />
              </button>
              {opening === s.id && <span className="busy-bar !absolute inset-x-0 bottom-0" />}
              {onMark && shots.length > 1 && <input type="checkbox" checked={on} aria-label={`Select ${s.name}`} onChange={() => toggle(s.id)} className={`absolute top-1 left-1 accent-powder transition-opacity focus-visible:opacity-100 ${marked.length ? '' : 'opacity-0 group-hover:opacity-100'}`} />}
              {(exported.length > 0 || (here && saved !== undefined)) && <span className="kept" data-on={exported.length ? exported.includes(s.id) : saved} title={exported.length ? 'Exported' : 'Saved on this device'}><svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4.500 10.500 3.500 3.500 7.500-8" /></svg></span>}
              {here && <Mark />}
            </li>
          )
        })}
      </ul>
      <div className="acts">
        {onApply && shots.length > 1 && (applied ? <span role="status" className="txt">Applied to {applied === 1 ? '1 photo' : `${applied} photos`}. <button className="link" onClick={onUndo}>Undo</button></span>
          : <button className="txt main" disabled={!canApply || !others || !!opening} title="Copies this look and every slider. Masks stay with the photo they were drawn on." onClick={onApply}>{marked.length ? `Apply look to ${others} selected` : 'Apply look to all'}</button>)}
        {marked.length > 0 && <><button className="txt" onClick={() => onRemove?.(marked)}>Remove {marked.length} selected</button><button className="txt" onClick={() => mark([])}>Clear selection</button></>}
        {adding ? <span role="status" className="num txt">Adding {Math.min(adding.done + 1, adding.of)} of {adding.of}…</span> : <button className="txt" onClick={onAdd}>Add photos</button>}
        {onRemove && !marked.length && <button className="txt" disabled={!!opening} onClick={() => onRemove([open])}>Remove photo</button>}
      </div>
    </section>
  )
}
