import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pencil } from './chrome'
import { recipeConfig, RECIPES, SIMS, type Recipe } from './recipeData'
import { thumb } from './thumbs'
import type { Config, Photo } from './types'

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
  return <span ref={box} className="relative block aspect-[3/2]"><span className="block size-full overflow-hidden bg-raised">{src && <img src={src} alt="" className="rise size-full object-cover" draggable={false} />}</span>{on && <Pencil />}</span>
}

const SHORT: Record<string, string> = { Kodak: 'Kodak', 'Fujicolor and Fujichrome': 'Fujicolor', 'CineStill, Agfa and others': 'CineStill, Agfa', 'Black and white': 'Black and white', 'Fujifilm film simulations': 'Simulations' }
export interface Look { id: string; name: string; group: string; recipe?: Recipe; config?: () => Config; src?: string; thumbKey?: string }
export const recipeLooks = (film: string | null): Look[] => [...RECIPES, ...SIMS].map((r) => ({ id: 'r:' + r.name, name: r.name, group: SHORT[r.group] ?? r.group, recipe: r, config: () => recipeConfig(r, film) }))

/** The contact strip under the photo: every look, on this photo, one click apart. */
export function Strip({ photo, looks, active, fresh, busy, onPick, onAll }: { photo: Photo; looks: Look[]; active: string; fresh: boolean; busy: boolean; onPick: (l: Look) => void; onAll: () => void }) {
  const rail = useRef<HTMLDivElement>(null)
  const groups = [...new Set(looks.map((l) => l.group))]
  const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth') as ScrollBehavior
  const show = (el: Element | null | undefined, start?: boolean) => { const r = rail.current; if (!r || !el) return; const b = el.getBoundingClientRect(), a = r.getBoundingClientRect(); if (start) r.scrollBy({ left: b.left - a.left - 12, behavior: smooth() }); else if (b.left < a.left + 60 || b.right > a.right - 60) r.scrollBy({ left: b.left - a.left - a.width / 2 + b.width / 2, behavior: smooth() }) }
  useEffect(() => { show(rail.current?.querySelector('[aria-pressed=true]')) }, [active])
  useEffect(() => {
    const r = rail.current!, wheel = (e: WheelEvent) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); r.scrollLeft += e.deltaY } }
    r.addEventListener('wheel', wheel, { passive: false })
    return () => r.removeEventListener('wheel', wheel)
  }, [])
  let last = ''
  return (
    <section aria-label="Looks" className="shrink-0 border-t border-line bg-raven">
      <div className="flex h-9 items-center gap-1 px-3 max-sm:hidden">
        <h2 className="mr-2 shrink-0 font-semibold">{fresh ? 'Choose a look' : 'Looks'}</h2>
        <div className="flex min-w-0 flex-1 gap-0.5 overflow-hidden" role="group" aria-label="Jump to">{groups.slice(1).map((g) => <button key={g} className="narrow rounded-[5px] px-2 py-1 whitespace-nowrap text-dim hover:bg-raised hover:text-ink" onClick={() => show(rail.current?.querySelector(`[data-group="${g}"]`), true)}>{g}</button>)}</div>
        <button className="narrow shrink-0 rounded-[5px] px-2 py-1 text-powder hover:bg-raised" onClick={onAll}>Open gallery</button>
      </div>
      <div ref={rail} className="flex gap-1.5 overflow-x-auto px-3 pt-1.5 pb-2 [--f:108px] max-sm:[--f:84px] min-[112.5rem]:[--f:132px]">
        {looks.map((l) => {
          const first = l.group !== last
          last = l.group
          return (
            <button key={l.id} data-group={first ? l.group : undefined} aria-pressed={l.id === active} title={l.name} onClick={() => onPick(l)} className={`w-[var(--f)] shrink-0 text-left focus-visible:outline-offset-[-2px] ${first && l.id !== looks[0].id ? 'ml-4' : ''}`}>
              <Frame photo={photo.url} id={l.thumbKey ?? l.id} config={l.config} src={l.src} on={l.id === active} />
              <span className={`narrow mt-1 block truncate ${l.id === active ? 'text-ink' : 'text-dim'}`}>{l.name}</span>
            </button>
          )
        })}
        {busy && <Making>Creating…</Making>}
      </div>
    </section>
  )
}
const Making = ({ children }: { children: ReactNode }) => <span role="status" className="order-first w-[var(--f)] shrink-0"><span className="grid aspect-[3/2] content-end bg-raised"><span className="busy-bar" /></span><span className="narrow mt-1 block text-dim">{children}</span></span>
