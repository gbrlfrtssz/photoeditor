import { useEffect, useRef } from 'react'

/* One red grease pencil mark for the whole page. It travels to the last thing chosen, lifting on the way and drawing itself again where it lands.
   Anything that wants it renders <Mark /> inside; the newest one that can be seen gets it, and when that goes away it returns to the one before. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const narrow = () => innerWidth <= 820
const marks: HTMLElement[] = [], pen = { on: null as HTMLElement | null, x: 0, y: 0, w: 0, h: 0, run: 0 }
let svg: SVGSVGElement | null = null, line: SVGPathElement | null = null, asked = 0, until = 0, following = false

const seen = (el: HTMLElement) => {
  if (!el.isConnected || !el.getBoundingClientRect().width) return false
  const cover = [...document.querySelectorAll<HTMLElement>('.layer, .blue')].filter((x) => x.offsetWidth).pop()
  return !cover || cover.contains(el)
}
const spot = () => { const r = pen.on!.getBoundingClientRect(), p = Math.max(3, r.width * 0.02); return { r, x: r.left - p, y: r.top - p, w: r.width + 2 * p, h: r.height + 2 * p } }
const place = (s: { x: number; y: number; w: number; h: number }) => { if (!svg) return; svg.style.transform = `translate(${s.x}px,${s.y}px)`; svg.style.width = `${s.w}px`; svg.style.height = `${s.h}px`; Object.assign(pen, { x: s.x, y: s.y, w: s.w, h: s.h }) }
function follow() {
  if (!svg) return
  if (!pen.on || !seen(pen.on)) { svg.style.opacity = '0'; return }
  const s = spot(), box = pen.on.closest('.strip, .roll, .chips, .body, .line, .side .in')?.getBoundingClientRect()
  const out = box && (s.r.left + s.w / 2 < box.left || s.r.right - s.w / 2 > box.right || s.r.top + s.h * 0.4 < box.top || s.r.bottom - s.h * 0.4 > box.bottom)
  const under = narrow() && !pen.on.closest('.side') && [...document.querySelectorAll<HTMLElement>('.pop'), ...document.querySelectorAll<HTMLElement>('.edit[data-side="true"]')].some((x) => x.offsetWidth)
  svg.style.opacity = out || under || document.querySelector('.edit[data-focus="true"]') ? '0' : '1'
  place(s)
}
function aim() {
  const to = [...marks].reverse().find(seen) ?? null
  if (!svg || !line || to === pen.on) return follow()
  const had = pen.on !== null && svg.style.opacity === '1', from = { ...pen }, id = ++pen.run, t0 = performance.now()
  pen.on = to
  if (!to || calm()) { line.style.strokeDasharray = ''; return follow() }
  const step = (t: number) => {
    if (id !== pen.run || pen.on !== to || !seen(to)) return
    const s = spot(), k = Math.min(1, Math.max(0, (t - t0) / 460)), e = 1 - (1 - k) ** 4, mix = (a: 'x' | 'y' | 'w' | 'h') => (had ? from[a] + (s[a] - from[a]) * e : s[a])
    svg!.style.opacity = '1'
    place({ x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h') })
    line!.style.strokeDasharray = `${!had ? e : k < 0.35 ? 1 - (k / 0.35) * 0.8 : 0.2 + 0.8 * ((k - 0.35) / 0.65)} 1`
    if (k < 1) requestAnimationFrame(step); else { line!.style.strokeDasharray = ''; pen.run++; follow() }
  }
  requestAnimationFrame(step)
}
const again = () => { cancelAnimationFrame(asked); asked = requestAnimationFrame(aim) }
/** Call after anything that may move the layout: the pencil keeps up while it settles. */
export function nudge() {
  again()
  until = performance.now() + 520
  if (following) return
  following = true
  const f = () => { if (performance.now() > until) { following = false; return aim() } if (!line?.style.strokeDasharray) follow(); requestAnimationFrame(f) }
  requestAnimationFrame(f)
}
addEventListener('scroll', () => { if (line) line.style.strokeDasharray = ''; pen.run++; follow() }, true)
addEventListener('resize', nudge)

export function Mark() {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => { const el = ref.current!.parentElement!; marks.push(el); again(); return () => { marks.splice(marks.lastIndexOf(el), 1); again() } }, [])
  return <span ref={ref} hidden data-mark />
}
export const PencilLayer = () => (
  <svg ref={(x) => { svg = x }} className="pencil" viewBox="0 0 150 100" preserveAspectRatio="none" aria-hidden>
    <path ref={(x) => { line = x }} pathLength={1} d="M6 5C38 1 104 6 146 3c4 27-1 62 1 93-42 4-98-2-143 2C0 70 6 34 3 1c9 3 17 3 25 2" />
  </svg>
)
