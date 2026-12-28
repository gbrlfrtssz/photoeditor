import { useCallback, useEffect, useRef, useState } from 'react'
import type { Spot } from './erase'
import type { Geo } from './geo'
import type { Config } from './types'

interface Step { edits: Record<string, Config>; active: string; geo: Geo; spots: Spot[] }
const text = (s: Step) => s.active + JSON.stringify(s.edits[s.active] ?? null) + JSON.stringify(s.geo) + s.spots.map((x) => x.id + x.on)

/** Undo and redo for the edits. A slider drag counts as one step: a step is stored once the change has been still for a moment. */
export function useHistory(photo: string, live: Step, restore: (s: Step) => void) {
  const h = useRef({ photo, now: live, past: [] as Step[], next: [] as Step[] }), kept = useRef(new Map<string, typeof h.current>()), latest = useRef(live)
  const [, bump] = useState(0)
  latest.current = live
  if (h.current.photo !== photo) { kept.current.set(h.current.photo, h.current); h.current = kept.current.get(photo) ?? { photo, now: live, past: [], next: [] } }
  const store = useCallback(() => {
    const s = h.current, v = latest.current
    if (v.edits === s.now.edits && v.active === s.now.active && v.geo === s.now.geo && v.spots === s.now.spots) return
    // Switching between versions without changing them is not an edit.
    if ((v.edits !== s.now.edits || v.geo !== s.now.geo || v.spots !== s.now.spots) && text(v) !== text(s.now)) { s.past.push(s.now); if (s.past.length > 80) s.past.shift(); s.next = [] }
    s.now = v
    bump((n) => n + 1)
  }, [])
  useEffect(() => { if (live.edits === h.current.now.edits && live.geo === h.current.now.geo && live.spots === h.current.now.spots) return store(); const t = setTimeout(store, 300); return () => clearTimeout(t) }, [live.edits, live.active, live.geo, live.spots, store])
  const go = (from: 'past' | 'next', to: 'past' | 'next') => {
    store()
    const s = h.current, step = s[from].pop()
    if (!step) return false
    s[to].push(s.now)
    s.now = step
    restore(step)
    bump((n) => n + 1)
    return true
  }
  const remap = useCallback((f: (e: Step['edits']) => Step['edits']) => {
    store()
    const s = h.current, on = (x: Step) => ({ ...x, edits: f(x.edits) })
    h.current = { ...s, now: on(s.now), past: s.past.map(on), next: s.next.map(on) }
  }, [store])
  const pending = live.edits !== h.current.now.edits || live.geo !== h.current.now.geo || live.spots !== h.current.now.spots
  return { remap, undo: () => go('past', 'next'), redo: () => go('next', 'past'), canUndo: pending || h.current.past.length > 0, canRedo: !pending && h.current.next.length > 0 }
}
