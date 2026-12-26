import { useEffect, useRef } from 'react'

/* The Afterframe: one red frame for the whole page. It travels to the last thing chosen and leaves two fading frames behind it on the way.
   Anything that wants it renders <Mark /> inside; the newest one that can be seen gets it, and when that goes away it returns to the one before. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const narrow = () => innerWidth <= 820
const marks: HTMLElement[] = [], pen = { on: null as HTMLElement | null, x: 0, y: 0, w: 0, h: 0, run: 0 }
let svg: HTMLElement | null = null, moving = false, asked = 0, until = 0, following = false
const trail: HTMLElement[] = []

const seen = (el: HTMLElement) => {
  if (!el.isConnected || !el.getBoundingClientRect().width) return false
  const cover = [...document.querySelectorAll<HTMLElement>('.layer, .blue')].filter((x) => x.offsetWidth).pop()
  return !cover || cover.contains(el)
}
const spot = () => { const r = pen.on!.getBoundingClientRect(), p = 3; return { r, x: r.left - p, y: r.top - p, w: r.width + 2 * p, h: r.height + 2 * p } }
type Box = { x: number; y: number; w: number; h: number }
const put = (el: HTMLElement, s: Box) => { el.style.transform = `translate(${s.x}px,${s.y}px)`; el.style.width = `${s.w}px`; el.style.height = `${s.h}px` }
const place = (s: Box) => { if (!svg) return; put(svg, s); Object.assign(pen, { x: s.x, y: s.y, w: s.w, h: s.h }) }
const still = () => { moving = false; trail.forEach((t) => { t.style.opacity = '0' }) }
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
  if (!svg || to === pen.on) return follow()
  const had = pen.on !== null && svg.style.opacity === '1', from = { ...pen }, id = ++pen.run, t0 = performance.now()
  pen.on = to
  if (!to || calm()) { still(); return follow() }
  moving = true
  const step = (t: number) => {
    if (id !== pen.run || pen.on !== to || !seen(to)) return
    const s = spot(), at = (ms: number): Box => {
      const k = Math.min(1, Math.max(0, (t - t0 - ms) / 420)), e = 1 - (1 - k) ** 4, mix = (a: keyof Box) => from[a] + (s[a] - from[a]) * e
      return had ? { x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h') } : { x: s.x - 14 * (1 - e), y: s.y - 14 * (1 - e), w: s.w + 28 * (1 - e), h: s.h + 28 * (1 - e) }
    }
    const left = Math.max(0, 1 - (t - t0) / 620)
    svg!.style.opacity = '1'
    place(at(0))
    trail.forEach((el, i) => { put(el, at(90 * (i + 1))); el.style.opacity = String(left * (i ? 0.35 : 0.6)) })
    if (left) requestAnimationFrame(step); else { still(); pen.run++; follow() }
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
  const f = () => { if (performance.now() > until) { following = false; return aim() } if (!moving) follow(); requestAnimationFrame(f) }
  requestAnimationFrame(f)
}
addEventListener('scroll', () => { still(); pen.run++; follow() }, true)
addEventListener('resize', nudge)

export function Mark() {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => { const el = ref.current!.parentElement!; marks.push(el); again(); return () => { marks.splice(marks.lastIndexOf(el), 1); again() } }, [])
  return <span ref={ref} hidden data-mark />
}
export const PencilLayer = () => (
  <div aria-hidden>
    {[1, 0].map((i) => <div key={i} className="pencil" ref={(e) => { if (e) trail[i] = e }} />)}
    <div className="pencil" ref={(e) => { svg = e; if (e) again() }} />
  </div>
)
