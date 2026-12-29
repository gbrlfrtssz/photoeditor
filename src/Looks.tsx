import { Fragment, useEffect, useRef, useState } from 'react'
import { Icon } from './chrome'
import { calm, Mark } from './pencil'
import { recipeConfig, RECIPES, SIMS, type Recipe } from './recipeData'
import { thumb } from './thumbs'
import type { Config, Direction, Photo, Reference } from './types'

/** One 3:2 frame of the contact sheet. The picture is made when the frame comes into view. */
export function Frame({ photo, id, config, on, src: given }: { photo: string; id: string; config?: () => Config; on: boolean; src?: string }) {
  const box = useRef<HTMLSpanElement>(null), [src, setSrc] = useState(given ?? ''), make = useRef(config)
  make.current = config
  useEffect(() => {
    if (given) return setSrc(given)
    let gone = false
    const io = new IntersectionObserver((e) => {
      if (!e.some((x) => x.isIntersecting)) return
      io.disconnect()
      if (make.current) thumb(photo, id, make.current).then((u) => !gone && setSrc(u)).catch(() => {})
    }, { rootMargin: '120px 400px' })
    io.observe(box.current!)
    return () => { gone = true; io.disconnect() }
  }, [photo, id, given])
  return <span ref={box} className="relative block aspect-[3/2]"><span className="block size-full overflow-hidden bg-raised">{src && <img src={src} alt="" className="rise size-full object-cover" draggable={false} />}</span>{on && <Mark />}</span>
}

const SHORT: Record<string, string> = { Kodak: 'Kodak', 'Fujicolor and Fujichrome': 'Fujicolor', 'CineStill, Agfa and others': 'CineStill, Agfa', 'Black and white': 'Black and white', 'Fujifilm film simulations': 'Simulations' }
export interface Look { id: string; name: string; group: string; recipe?: Recipe; config?: () => Config; src?: string; thumbKey?: string }
export const recipeLooks = (film: string | null): Look[] => [...RECIPES, ...SIMS].map((r) => ({ id: 'r:' + r.name, name: r.name, group: SHORT[r.group] ?? r.group, recipe: r, config: () => recipeConfig(r, film) }))

/** The ones people know by name come first; the rest are one click away. */
const FAVES = ['Kodachrome 64', 'Kodak Portra 400', 'Kodak Gold 200', 'Fujicolor Superia 100', 'Fujicolor Pro 400H', 'CineStill 800T', 'Velvia v2', 'Eterna v2', 'Kodak Ektar 100', 'Polaroid', 'Agfa Vista 100', 'Kodak Tri-X 400', 'Ilford HP5 Plus 400']
/** Keeps the chosen frame of a strip in view, and lets the mouse wheel roll it. */
export function useStrip(chosen: string) {
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => { const r = rail.current, el = r?.querySelector('[aria-pressed=true], [aria-checked=true]'); if (!r || !el) return; const b = el.getBoundingClientRect(), a = r.getBoundingClientRect(); if (b.left < a.left + 30 || b.right > a.right - 60) r.scrollBy({ left: b.left - a.left - a.width / 2 + b.width / 2, behavior: calm() ? 'auto' : 'smooth' }) }, [chosen])
  useEffect(() => {
    const r = rail.current!, wheel = (e: WheelEvent) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); r.scrollLeft += e.deltaY } }
    r.addEventListener('wheel', wheel, { passive: false })
    return () => r.removeEventListener('wheel', wheel)
  }, [])
  return rail
}
/** The looks under the photo, each one shown on this photo. */
export function Strip({ photo, looks, active, onPick, onAll, onKeep }: { onKeep?: () => void; photo: Pick<Photo, 'url'>; looks: Look[]; active: string; onPick: (l: Look) => void; onAll: () => void }) {
  const rail = useStrip(active), known = looks.filter((l) => l.recipe), mine = looks.filter((l) => l.group === 'My looks'), list = [looks[0], ...mine, ...known.filter((l) => l.id === active && !FAVES.includes(l.name)), ...FAVES.flatMap((n) => known.find((l) => l.name === n) ?? [])]
  return (
    <div ref={rail} className="strip" aria-label="Film looks" role="group">
      {list.map((l, i) => <Fragment key={l.id}>{i === 1 && onKeep && <button onClick={onKeep}><span className="pic box"><Icon name="keep" /></span><span className="cap">Save this look</span></button>}<button aria-pressed={l.id === active} title={l.name} onClick={() => onPick(l)}><span className="pic"><Frame photo={photo.url} id={l.thumbKey ?? l.id} config={l.config} src={l.src} on={l.id === active} /></span><span className="cap">{l.group === 'My looks' && <svg viewBox="0 0 20 20" width="13" height="13" fill="currentColor" className="mr-1 -mt-0.5 inline text-powder" aria-label="My look:"><path d="M5.500 3h9v14L10 13.500 5.500 17z" /></svg>}{l.name}</span></button></Fragment>)}
      <button onClick={onAll}><span className="pic box"><Icon name="grid" /></span><span className="cap">All {RECIPES.length} films</span></button>
    </div>
  )
}
/** The references, each one an edit of its own. */
export function RefStrip({ refs, directions, active, working, onPick, onFind }: { refs: Reference[]; directions: Direction[]; active: string; working: string[]; onPick: (r: Reference) => void; onFind: () => void }) {
  const rail = useStrip(active)
  return (
    <div ref={rail} className="strip" aria-label="Visual references" role="group">
      <button onClick={onFind}><span className="pic box"><Icon name="find" /></span><span className="cap">Find or add</span></button>
      {refs.map((r) => { const d = directions.find((x) => x.reference_id === r.id), busy = working.includes(r.id), name = busy ? 'Matching…' : d ? d.reading?.style_label || 'Measured match' : 'Not matched yet'
        return <button key={r.id} aria-pressed={r.id === active} title={name} onClick={() => onPick(r)}><span className="pic"><img src={r.url} alt={r.name} draggable={false} />{busy && <span className="busy-bar !absolute inset-x-0 bottom-0" />}{r.id === active && <Mark />}</span><span className="cap">{name}</span></button> })}
    </div>
  )
}
