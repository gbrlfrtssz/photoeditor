import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent } from 'react'
import Adjust from './Adjust'
import { Icon, IconButton, Pencil, Segments, Shortcuts } from './chrome'
import { MAX_REFS, neutral, same } from './config'
import { Strip, recipeLooks, type Look } from './Looks'
import { AnalysisPanel, ReferencePanel } from './Panels'
import Recipes, { RecipePanel } from './Recipes'
import { filmName, GRAIN, recipeConfig, RECIPES, SIMS, type Recipe } from './recipeData'
import Roll, { finishShot, MAX_SHOTS, shotFrom, type Shot, type Work } from './Roll'
import { zip } from './zip'
import RawSwitch, { refilm, useRaw } from './RawSwitch'
import References from './References'
import { analyse as askAnalysis, downloadsReady, extras, readStyle, desktopReady } from './claude'
import { run } from './engineClient'
import { isRaf, rafJpeg, readExif, withExif } from './exif'
import { MaskLayer, MaskPanel, type Brush } from './Masks'
import Scope, { usePixels } from './Scope'
import Stage, { FIT, useEdited, zoomBy, type View, type Zoom } from './Stage'
import { Busy, Notice } from './ui'
import { useHistory } from './useHistory'
import MotionEditor from './motion/MotionEditor'
import type { Incoming, Job } from './motion/session'
import VideoEditor from './video/VideoEditor'
import type { Analysis, Config, Direction, Mask, Measured, Photo, Reading, Reference, Report } from './types'

type Tab = 'analysis' | 'reference' | 'adjust' | 'masks'
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const NONE = 'own'
const VIEWS: [View, string][] = [['compare', 'Before / After'], ['original', 'Original'], ['edited', 'Edited'], ['side', 'Side by side']]

// The installed app has its own icon: six shutter blades.
desktopReady.then((d) => {
  if (!d?.app) return
  const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = c.height = 256
  x.fillStyle = '#131313'; x.beginPath(); x.roundRect(16, 16, 224, 224, 50); x.fill()
  x.strokeStyle = '#b4d3ea'; x.lineWidth = 13; x.lineCap = 'round'; x.beginPath(); x.arc(128, 128, 76, 0, 7); x.stroke()
  for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3, b = a + 1.95; x.beginPath(); x.moveTo(128 + 34 * Math.cos(a), 128 + 34 * Math.sin(a)); x.lineTo(128 + 76 * Math.cos(b - 0.9), 128 + 76 * Math.sin(b - 0.9)); x.stroke() }
  d.app.dock.setIcon(c.toDataURL('image/png')).catch(() => {})
}, () => {})

export default function App() {
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [shots, showShots] = useState<Shot[]>([]), roll = useRef<Shot[]>([]), setShots = (f: (s: Shot[]) => Shot[]) => { roll.current = f(roll.current); showShots(roll.current) }
  const [adding, setAdding] = useState<{ done: number; of: number } | null>(null), [opening, setOpening] = useState(''), [marked, setMarked] = useState<string[]>([]), [applied, setApplied] = useState<{ id: string; work: Work }[]>([])
  const uploading = !!adding && !photo
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [refs, setRefs] = useState<Reference[]>([])
  const [directions, setDirections] = useState<Direction[]>([])
  const [refId, setRefId] = useState<string | null>(null)
  const [active, setActive] = useState(NONE)
  const [edits, setEdits] = useState<Record<string, Config>>({})
  const [main, setMain] = useState<'photo' | 'references' | 'recipes'>('photo')
  const [view, setView] = useState<View>('compare')
  const [tab, setTab] = useState<Tab>('analysis')
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [exporting, setExporting] = useState(false)
  const [over, setOver] = useState(false)
  const [maskId, setMaskId] = useState<string | null>(null)
  const [showMask, setShowMask] = useState(true)
  const [brush, setBrush] = useState<Brush>({ on: false, size: 0.06, feather: 60, erase: false, snap: false, edit: false, take: false })
  const [space, setSpace] = useState<'photo' | 'motion' | 'video'>('photo'), [visited, setVisited] = useState(false), [moved, setMoved] = useState(false), [job, setJob] = useState<Job | null>(null), [incoming, setIncoming] = useState<Incoming | null>(null)
  const [left, setLeft] = useState(true), [right, setRight] = useState(true), [focus, setFocus] = useState(false), [scope, setScope] = useState(() => innerWidth >= 640)
  const [dock, setDock] = useState<number | null>(null), [dragging, setDragging] = useState(false)
  const [zoom, setZoom] = useState<Zoom>(FIT), [hand, setHand] = useState(false), [peek, setPeek] = useState(false)
  const [help, setHelp] = useState(false), [toast, setToast] = useState<{ n: number; text: string } | null>(null)
  // A film swap that comes with RAW or JPEG is not an edit, so the undo steps follow it.
  const remap = useRef<(f: (e: Record<string, Config>) => Record<string, Config>) => void>(() => {})
  const refilmed = useCallback((f: (e: Record<string, Config>) => Record<string, Config>) => { remap.current(f); setEdits(f) }, [])
  const [grain, keepGrain] = useState(() => { try { const v = Number(localStorage.getItem('recipe-grain') ?? GRAIN); return v >= 0 && v <= 100 ? v : GRAIN } catch { return GRAIN } })
  const raw = useRaw(setPhoto, refilmed)
  const input = useRef<HTMLInputElement>(null)
  const current = useRef<string | null>(null)
  const visit = useRef(0) // goes up each time a photo opens, so work started before that can be told apart
  const keepPicking = useRef(false)

  const config = edits[active] ?? neutral()
  const [blank] = useState(neutral)
  const cfg = edits[active] ?? blank
  const untouched = same(cfg, blank)
  const proposal = directions.find((d) => d.reference_id === active)
  const reference = refs.find((r) => r.id === refId) ?? null
  const recipe = [...RECIPES, ...SIMS].find((r) => 'r:' + r.name === active) ?? null
  const { edited, original, error: renderError } = useEdited(photo, cfg, untouched)

  /** Runs a task with busy and error state. Results for a photo that was since left are dropped. */
  const task = useCallback(async <T,>(key: string, work: () => Promise<T>, done: (v: T) => void) => {
    const at = visit.current
    setBusy((b) => ({ ...b, [key]: true }))
    setErrors((e) => ({ ...e, [key]: '' }))
    try {
      const v = await work()
      if (visit.current === at) done(v)
    } catch (e) {
      if (visit.current === at) setErrors((x) => ({ ...x, [key]: (e as Error).message }))
    } finally {
      if (visit.current === at) setBusy((b) => ({ ...b, [key]: false }))
    }
  }, [])

  /** An analysis finishes even if another photo was opened meanwhile; it is then kept with its own photo. */
  const asking = useRef(new Set<string>())
  async function analyse(p: Photo) {
    setBusy((b) => ({ ...b, analysis: true })); setErrors((e) => ({ ...e, analysis: '' }))
    if (asking.current.has(p.id)) return
    asking.current.add(p.id)
    try {
      const a = await askAnalysis(p.blob, p.measured)
      if (current.current === p.id) setAnalysis(a); else setShots((l) => l.map((x) => (x.id === p.id ? { ...x, work: { ...x.work, analysis: a } } : x)))
    } catch (e) { if (current.current === p.id) setErrors((x) => ({ ...x, analysis: (e as Error).message })) } finally { asking.current.delete(p.id); if (current.current === p.id) setBusy((b) => ({ ...b, analysis: false })) }
  }

  /** The open photo's work, as it is kept while another photo is open. */
  const working = (): Work | null => {
    const s = photo && roll.current.find((x) => x.id === photo.id)
    return s ? { analysis, directions, refId, active, edits: refilm(edits, photo.film, s.film), maskId, jpeg: raw.state.status === 'ready' && !raw.state.on } : null
  }
  const latest = useRef(working), shown = useRef(photo); latest.current = working; shown.current = photo
  const store = () => { const id = shown.current?.id, w = latest.current(); if (id && w) setShots((l) => l.map((x) => (x.id === id ? { ...x, work: w } : x))) }

  const busyOpening = useRef(false)
  async function openShot(id: string, keep = true) {
    const s = roll.current.find((x) => x.id === id)
    if (!s || busyOpening.current || id === current.current) return
    busyOpening.current = true; setOpening(id)
    try {
      const raf = isRaf(s.file), pic = raf ? await rafJpeg(s.file) : s.file
      raw.cancel()
      const [exif, { developed, ...r }] = await Promise.all([readExif(pic), run<{ width: number; height: number; measured: Measured; blob: Blob; developed: boolean }>('load', { file: pic, id })])
      const from = shown.current, was = from && roll.current.find((x) => x.id === from.id)
      if (was && keep) { store(); remap.current((e) => refilm(e, from.film, was.film)) }
      const old = from?.url
      if (old) setTimeout(() => URL.revokeObjectURL(old), 2000)
      const p: Photo = { id, name: s.name, format: raf ? 'RAF' : s.file.type.split('/')[1].toUpperCase(), raf, bytes: s.file.size, exif: exif.info, segment: exif.segment, film: exif.film, ...r, url: URL.createObjectURL(r.blob) }
      const w = roll.current.find((x) => x.id === id)!.work
      current.current = id; visit.current++
      setPhoto(p); setAnalysis(w.analysis); setDirections(w.directions); setRefId(w.refId); setActive(w.active); setEdits(w.edits); setMaskId(w.maskId); setBrush((b) => ({ ...b, on: false, edit: false, take: false }))
      setBusy({}); setErrors({}); setExporting(false); setApplied([])
      if (raf) raw.start(s.file, pic, p, developed, !w.jpeg); else raw.stop()
      if (!w.analysis) analyse(p)
    } catch (e) { setErrors((x) => ({ ...x, upload: `${s.name}: ${(e as Error).message}` })) } finally { busyOpening.current = false; setOpening('') }
  }
  /** Adds photos to the roll and opens the first new one. The others follow while you work. */
  async function add(files: File[]) {
    if (!files.length) return
    const good = files.filter((f) => isRaf(f) || TYPES.includes(f.type)), fit = good.slice(0, MAX_SHOTS - roll.current.length), bad: string[] = files.filter((f) => !good.includes(f)).map((f) => f.name || 'A file')
    let note = '', first = true
    setErrors((e) => ({ ...e, upload: '' }))
    if (fit.length) setAdding((a) => ({ done: a?.done ?? 0, of: (a?.of ?? 0) + fit.length }))
    for (const f of fit) {
      try {
        const s = await shotFrom(f)
        setShots((l) => [...l, s])
        if (first) { first = false; if (!current.current) { setMain('photo'); setTab('analysis') } await openShot(s.id) }
      } catch (e) { bad.push(f.name); note = (e as Error).message }
      setAdding((a) => (a && a.done + 1 < a.of ? { ...a, done: a.done + 1 } : null))
    }
    const text = [bad.length === 1 && files.length === 1 ? note || 'Use a RAF, JPG, PNG or WebP file.' : bad.length ? `${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` and ${bad.length - 3} more` : ''} could not be opened. Use RAF, JPG, PNG or WebP files.` : '', good.length > fit.length ? `Up to ${MAX_SHOTS} photos fit at a time, so ${good.length - fit.length} were left out.` : ''].filter(Boolean).join(' ')
    if (text) setErrors((x) => ({ ...x, upload: text }))
  }
  async function removeShots(ids: string[]) {
    const i = roll.current.findIndex((x) => x.id === current.current), stay = roll.current.filter((x) => !ids.includes(x.id)), gone = ids.includes(current.current ?? '')
    if (busyOpening.current) return
    if (gone && stay.length) { const next = roll.current.slice(i).find((x) => !ids.includes(x.id)) ?? stay[stay.length - 1]; await openShot(next.id, false); if (current.current !== next.id) return }
    for (const x of roll.current) if (ids.includes(x.id)) { URL.revokeObjectURL(x.url); run('leave', { id: x.id }) }
    setShots((l) => l.filter((x) => !ids.includes(x.id))); setMarked([]); setApplied([])
    if (stay.length || !gone) return
    if (photo) URL.revokeObjectURL(photo.url)
    current.current = null; visit.current++
    raw.stop()
    refs.forEach((r) => { URL.revokeObjectURL(r.url); run('forget', { id: r.id }) })
    setPhoto(null); setAnalysis(null); setRefs([]); setDirections([]); setRefId(null); setActive(NONE); setEdits({}); setMain('photo'); setTab('analysis'); setBusy({}); setErrors({}); setExporting(false); setMaskId(null)
  }
  /** Copies the look on screen to the other photos, or to the selected ones. Masks stay where they are: they were drawn for one photo. */
  function applyToOthers() {
    if (!photo) return
    const key = active.startsWith('r:') ? active : NONE, to = roll.current.filter((x) => x.id !== photo.id && (!marked.length || marked.includes(x.id)))
    setApplied(to.map(({ id, work }) => ({ id, work })))
    setShots((l) => l.map((x) => {
      if (!to.includes(x)) return x
      const w = x.work, keep = Object.fromEntries(Object.entries(w.edits).filter(([k]) => !k.startsWith('r:') || k === key))
      return { ...x, work: { ...w, active: key, edits: { ...keep, [key]: { ...refilm({ [key]: structuredClone(cfg) }, photo.film, x.film)[key], masks: w.edits[w.active]?.masks ?? [] } } } }
    }))
  }
  function undoApply() { setShots((l) => l.map((x) => { const was = applied.find((a) => a.id === x.id); return was ? { ...x, work: was.work } : x })); setApplied([]) }
  async function addRefs(files: File[]) {
    if (!photo) return
    const good = files.filter((f) => TYPES.includes(f.type)).slice(0, Math.max(0, MAX_REFS - refs.length))
    setMain('references')
    const seen = visit.current
    if (!good.length) return setErrors((e) => ({ ...e, refs: refs.length >= MAX_REFS ? `You can keep ${MAX_REFS} references at a time. Remove one first.` : 'That was not a picture this page can open. Copy the image itself (not its link), or save it and drop the file here.' }))
    setErrors((e) => ({ ...e, refs: '' }))
    const added: Reference[] = []
    let errored = false
    for (const f of good) {
      try {
        const id = crypto.randomUUID(), r = await run<{ width: number; height: number; measured: Measured; blob: Blob }>('reference', { file: f, id })
        const ref: Reference = { id, name: f.name, ...r, url: URL.createObjectURL(r.blob) }
        added.push(ref)
        setRefs((x) => [...x, ref])
        if (visit.current === seen) { setRefId(id); setTab('reference') }
      } catch (e) { errored = true; setErrors((x) => ({ ...x, refs: (e as Error).message })) }
    }
    if (files.length > good.length && !errored) setErrors((e) => ({ ...e, refs: `Only ${good.length} of ${files.length} photos were added. Up to ${MAX_REFS} JPG, PNG or WebP photos fit at a time.` }))
    if (added.length && !creating && visit.current === seen) create(added) // editing starts straight away; with several, the page stays here
  }
  function dropRef(id: string) {
    run('forget', { id })
    setRefs((x) => x.filter((r) => r.id !== id)); setDirections((x) => x.filter((d) => d.reference_id !== id))
    if (refId === id) setRefId(null)
    if (active === id) setActive(NONE)
    setShots((l) => l.map((x) => ({ ...x, work: { ...x.work, directions: x.work.directions.filter((d) => d.reference_id !== id), refId: x.work.refId === id ? null : x.work.refId, active: x.work.active === id ? NONE : x.work.active } })))
  }
  async function create(list: Reference[]) {
    if (!photo) return
    const at = visit.current
    let first = true
    for (const r of list) {
      if (first) { setRefId(r.id); setTab('reference'); setActive((a) => (a.startsWith('r:') ? NONE : a)) }
      await task(`dir-${r.id}`, async () => {
        let reading: Reading | null = null, ai_error = ''
        try { reading = await readStyle(photo.blob, r.blob, photo.measured, r.measured) } catch (e) { ai_error = (e as Error).message }
        if (visit.current !== at) throw new Error('left')
        const add = reading && extras(reading)
        const s = await run<{ config: Config; report: Report }>('solve', { id: r.id, transfer: reading?.transfer, extras: add?.set, ignore: reading?.scene_only_colours })
        if (add) s.report.explanations.push(...add.notes)
        return { ...s, reading, ai_error, reference_id: r.id } satisfies Direction
      }, (d) => {
        setDirections((x) => [...x.filter((y) => y.reference_id !== r.id), d])
        setEdits((x) => ({ ...x, [r.id]: { ...d.config, masks: x[r.id]?.masks ?? x[active]?.masks ?? [] } }))
        if (first) { setActive(r.id); setRefId(r.id); if (!keepPicking.current && list.length === 1) setMain('photo'); first = false }
      })
      if (visit.current !== at) return
    }
  }
  const setGrain = (v: number) => {
    keepGrain(v)
    try { localStorage.setItem('recipe-grain', String(v)) } catch { /* private window: it lasts until the page closes */ }
    if (recipe && photo) change({ ...cfg, grain: recipeConfig(recipe, photo.film, v).grain })
  }
  const mask = cfg.masks.find((m) => m.id === maskId) ?? null
  const setMask = (m: Mask) => setEdits((e) => { const c = e[active] ?? neutral(); return { ...e, [active]: { ...c, masks: c.masks.map((x) => (x.id === m.id ? m : x)) } } })
  function applyRecipe(r: Recipe, stay?: boolean) {
    if (!photo) return
    const key = 'r:' + r.name
    setEdits((e) => { const keep = Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('r:') || k === active)); return { ...keep, [key]: { ...recipeConfig(r, photo.film, grain), masks: e[active]?.masks ?? [] } } })
    setActive(key); if (!stay) setTab('reference')
  }
  const spaceRef = useRef(space); spaceRef.current = space
  const pasted = useRef<(f: File[]) => void>(() => {})
  pasted.current = (f) => (photo ? addRefs(f) : add(f))
  useEffect(() => {
    const on = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length && spaceRef.current === 'photo') { e.preventDefault(); pasted.current(f) } }
    addEventListener('paste', on)
    return () => removeEventListener('paste', on)
  }, [])
  const open = (id: string) => { setActive(id); if (id !== NONE && !id.startsWith('r:')) setRefId(id); setMain('photo') }
  const change = (c: Config) => setEdits((e) => ({ ...e, [active]: c }))
  const dropProps = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true) },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) },
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files]; setSpace('photo'); if (space !== 'photo' || !photo || main !== 'references') add(f) /* References takes its own drops */ },
  }
  const creating = Object.entries(busy).some(([k, v]) => k.startsWith('dir-') && v)
  const label = (d: Direction) => d.reading?.style_label || 'Measured match'
  const file = <input ref={input} type="file" multiple accept=".raf,.RAF,.jpg,.jpeg,.png,.webp" className="hidden" aria-label="Choose a photo" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = '' }} />

  // Undo, looks, scopes and shortcuts
  const say = (text: string) => setToast((t) => ({ n: (t?.n ?? 0) + 1, text }))
  const history = useHistory(photo?.id ?? '', { edits, active }, (s) => {
    const known = s.active === NONE || s.active.startsWith('r:') || refs.some((r) => r.id === s.active)
    setEdits(s.edits); setActive(known ? s.active : NONE)
    if (known && refs.some((r) => r.id === s.active)) setRefId(s.active)
  })
  remap.current = history.remap
  const undo = () => history.undo() && say('Undone'), redo = () => history.redo() && say('Redone')
  const looks = useMemo<Look[]>(() => photo ? [
    { id: NONE, name: 'My own edit', group: 'Start', src: !edits[NONE] || same(edits[NONE], blank) ? photo.url : active === NONE ? edited : undefined, thumbKey: JSON.stringify(edits[NONE]), config: () => edits[NONE] },
    ...directions.map((d) => ({ id: d.reference_id, name: d.reading?.style_label || 'Measured match', group: 'References', config: () => ({ ...d.config, masks: [] }) })),
    ...recipeLooks(photo.film)] : [], [photo, directions, edits[NONE], active, active === NONE && edited])
  const pick = (l: Look) => {
    const stay = tab === 'adjust' || tab === 'masks'
    if (l.recipe) applyRecipe(l.recipe, stay)
    else { open(l.id); if (!stay) setTab(l.id === NONE ? 'analysis' : 'reference') }
    setMain('photo')
    if (view === 'original') setView('edited')
    say(l.name)
  }
  const before = usePixels(photo && scope && space === 'photo' ? original : ''), after = usePixels(photo && scope && space === 'photo' && !untouched ? edited : '')
  const pixels = untouched ? before : after ?? before
  const enterFocus = (on: boolean) => {
    setFocus(on)
    // The browser may refuse full screen inside a frame. The focus view works without it.
    try { if (on) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) } catch { /* not available */ }
  }
  useEffect(() => { const on = () => { if (!document.fullscreenElement) setFocus(false) }; document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on) }, [])
  useEffect(() => { setZoom(FIT); setHand(false) }, [photo?.id])
  const showTab = (t: Tab) => { setTab(t); if (t === 'adjust' || t === 'masks') setMain('photo'); if (t === 'masks') setView('edited') }

  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const t = e.target as HTMLElement
    if (document.querySelector('dialog[open]') || t.closest?.('input:not([type=range]):not([type=checkbox]):not([type=radio]),textarea,[contenteditable]')) return
    const k = e.key.toLowerCase(), used = () => e.preventDefault()
    if (e.key === 'Escape') { setExporting(false); if (focus) enterFocus(false); return }
    if (k === '?') { used(); return setHelp(true) }
    if (!photo || space !== 'photo') return
    if ((e.ctrlKey || e.metaKey) && !e.altKey) { if (k === 'z') { used(); if (e.shiftKey) redo(); else undo() } else if (k === 'y') { used(); redo() } return }
    if (e.altKey || t.closest?.('select')) return
    if (k === 'b' && !e.repeat) setPeek(true)
    else if (k === '[') setLeft(!left)
    else if (k === ']') setRight(!right)
    else if (main !== 'photo') return
    else if ('1234'.includes(k)) setView(VIEWS[Number(k) - 1][0])
    else if (k === 'j' || k === 'k') { const i = looks.findIndex((l) => l.id === active), l = looks[i + (k === 'j' ? -1 : 1)]; if (l) pick(l) }
    else if ((k === 'arrowleft' || k === 'arrowright') && !t.closest?.('input,[role=slider],[role=separator]')) { const x = shots[shots.findIndex((v) => v.id === photo.id) + (k === 'arrowleft' ? -1 : 1)]; if (x) { used(); openShot(x.id) } }
    else if (k === '+' || k === '=') zoomBy(1.4)
    else if (k === '-') zoomBy(1 / 1.4)
    else if (k === '0') setZoom(FIT)
    else if (k === 'h') setHand(!hand)
    else if (k === 'f') enterFocus(!focus)
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => keys.current(e), up = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'b') setPeek(false) }, off = () => setPeek(false)
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', off)
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', off) }
  }, [])

  useEffect(() => {
    if (!exporting) return
    const away = (e: Event) => { if (!(e.target as HTMLElement).closest?.('[data-export]')) setExporting(false) }
    addEventListener('pointerdown', away)
    return () => removeEventListener('pointerdown', away)
  }, [exporting])

  const grow = (w: number) => setDock(Math.round(Math.min(innerWidth * 0.55, Math.max(320, w))))
  const grip = {
    onPointerDown: (e: PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDragging(true) },
    onPointerMove: (e: PointerEvent) => { if (dragging) grow(e.currentTarget.parentElement!.getBoundingClientRect().right - e.clientX) },
    onPointerUp: () => setDragging(false), onPointerCancel: () => setDragging(false), onDoubleClick: () => setDock(null),
  }

  const bottom = !focus && (
    <footer className="flex h-11 shrink-0 items-center border-t border-line bg-raven px-2">
      <span className="flex-1" />
      <nav aria-label="Workspace" className="flex h-full">
        {([['photo', 'Photo'], ['motion', 'Motion'], ['video', 'Video']] as const).map(([v, n]) => <button key={v} aria-current={space === v ? 'page' : undefined} onClick={() => { setSpace(v); setExporting(false); if (v === 'video') setVisited(true); if (v === 'motion') setMoved(true) }} className={`relative flex items-center gap-2 px-5 transition-colors focus-visible:outline-offset-[-2px] ${space === v ? 'text-powder' : 'text-dim hover:text-ink'}`}><Icon name={v} />{n}{space === v && <span className="absolute inset-x-3 top-0 h-0.5 bg-powder" />}</button>)}
      </nav>
      <span className="flex flex-1 justify-end"><IconButton icon="keys" label="Keyboard shortcuts" keys="?" onClick={() => setHelp(true)} /></span>
    </footer>
  )
  const dropping = over && photo && space === 'photo' && <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-black/60"><p className="rounded-lg border border-powder bg-panel px-6 py-4 text-lg font-semibold">{main === 'references' ? 'Drop to add a reference' : 'Drop to add photos'}</p></div>
  const dialog = help && <Shortcuts reel={space === 'video'} onClose={() => setHelp(false)} />

  // The video workspace stays alive while you go back to the photo, so nothing in it is lost.
  const openPhoto = photo ? async () => new File([await run<Blob>('export', { config: cfg, type: 'image/jpeg', quality: 0.95 })], photo.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : null
  const video = visited && <VideoEditor key="video" shown={space === 'video'} grain={grain} openPhoto={openPhoto} incoming={incoming} onAnimate={(j) => { setMoved(true); setJob(j); setSpace('motion') }} />
  const motion = moved && <MotionEditor key="motion" shown={space === 'motion'} job={job} openPhoto={openPhoto} onReel={(f, shot) => { setVisited(true); setIncoming({ file: f, shot }); setSpace('video') }} />

  if (space !== 'photo') return <div className="shell" {...dropProps}>{file}{video}{motion}{bottom}{dialog}</div>
  if (!photo) return <div className="shell" {...dropProps}>{file}{video}{motion}<Start over={over} uploading={uploading} error={errors.upload} onOpen={() => input.current?.click()} />{bottom}{dialog}</div>

  const nav = (on: boolean) => `flex w-full items-center justify-between gap-2 rounded-[5px] px-3 py-2 text-left transition-colors max-lg:justify-center max-lg:rounded-none max-lg:border-b-2 max-lg:px-1 max-lg:text-[13px] max-lg:[font-stretch:84%] ${on ? 'bg-raised text-powder max-lg:border-powder max-lg:bg-transparent' : 'hover:bg-raised/60 max-lg:border-transparent'}`
  const replace = <><button className="link whitespace-nowrap" aria-label="Add photos" onClick={() => input.current?.click()}>Add<span className="max-lg:hidden"> photos</span></button><button className="link" disabled={!!opening} onClick={() => removeShots([photo.id])}>Remove</button></>
  const layer = tab === 'masks' && view === 'edited' && mask && !peek ? <MaskLayer key={mask.id} mask={mask} ratio={photo.width / photo.height} show={showMask} brush={brush} photo={{ key: photo.url, blob: async () => photo.blob }} onChange={setMask} onDraw={() => setShowMask(true)} /> : undefined
  const tabs: [Tab, string][] = [['analysis', 'Analysis'], ['reference', recipe ? 'Recipe' : 'Reference'], ['adjust', 'Adjust'], ['masks', 'Masks']]
  const gallery = main !== 'photo', atStart = recipe ? same({ ...cfg, masks: [] }, recipeConfig(recipe, photo.film, grain)) : !!proposal && same({ ...cfg, masks: [] }, proposal.config)
  return (
    <div className="shell" {...dropProps}>
      {file}
      {!focus && <header className="relative z-30 flex h-11 shrink-0 items-center gap-1 border-b border-line bg-raven px-2">
        <IconButton icon="left" label="Left panel" keys="[" aria-pressed={left} className="max-lg:hidden" onClick={() => setLeft(!left)} />
        <div className="flex min-w-0 items-center gap-2 lg:hidden"><img src={original} alt="" className="size-8 shrink-0 object-cover" /><div className="narrow min-w-0 leading-tight"><p className="truncate font-semibold">{photo.name}</p><div className="flex gap-2">{replace}</div></div></div>
        <p className="min-w-0 flex-1 truncate px-3 text-center text-dim max-lg:invisible">{untouched ? 'No edits yet. Choose a look below the photo, or copy one from a reference.' : <><span className="text-ink">{looks.find((l) => l.id === active)?.name}</span>{active !== NONE && (atStart ? '. Fine-tune it in Adjust, or export it.' : ', adjusted')}</>}</p>
        <IconButton icon="undo" label="Undo" keys="Ctrl Z" disabled={!history.canUndo} onClick={undo} />
        <IconButton icon="redo" label="Redo" keys="Ctrl Shift Z" disabled={!history.canRedo} onClick={redo} />
        <IconButton icon="scope" label="Scopes" aria-pressed={scope} onClick={() => setScope(!scope)} />
        <IconButton icon="right" label="Right panel" keys="]" aria-pressed={right} className="max-lg:hidden" onClick={() => setRight(!right)} />
        <IconButton icon="below" label="Details panel" aria-pressed={right} className="lg:hidden" onClick={() => setRight(!right)} />
        <div data-export><button className="btn-main ml-1" aria-expanded={exporting} onClick={() => setExporting(!exporting)}>Export</button>
        {exporting && <ExportBar photo={photo} config={cfg} label={proposal ? label(proposal) : recipe?.name ?? ''} untouched={untouched} shots={shots} marked={marked} current={() => { store(); return roll.current }} />}</div>
      </header>}
      <div className="desk" data-left={left && !focus} data-right={right && !focus} data-dragging={dragging} inert={!!opening} style={dock ? ({ '--r': `${dock}px` } as CSSProperties) : undefined}>
        <aside className={`min-w-0 overflow-hidden bg-raven max-lg:shrink-0 lg:border-r lg:border-line ${focus ? 'max-lg:hidden' : ''}`} inert={focus || (!left && innerWidth >= 1024)}>
          <div className="side h-full lg:overflow-y-auto lg:p-3">
            <div className="max-lg:hidden">
              <button className="block w-full overflow-hidden" onClick={() => setMain('photo')} aria-label="Show current photo"><img src={original} alt={photo.name} className="max-h-40 w-full object-cover" /></button>
              <p className="mt-2 truncate font-semibold" title={photo.name}>{photo.name}</p>
              <div className="flex gap-3">{replace}</div>
            </div>
            {errors.upload && <div className="p-3 lg:px-0"><Notice bad>{errors.upload}</Notice></div>}
            <nav className="flex border-line max-lg:border-b lg:mt-4 lg:block lg:space-y-0.5" aria-label="Steps">
              <div className="flex-1"><button className={nav(!gallery && tab === 'analysis')} onClick={() => { setMain('photo'); setTab('analysis'); setRight(true) }}>AI analysis<span className="text-dim max-lg:hidden">{busy.analysis ? 'Working' : analysis ? 'Ready' : ''}</span></button></div>
              <div className="flex-1"><button className={nav(main === 'references')} onClick={() => setMain('references')}>Visual references<span className="num text-dim max-lg:hidden">{refs.length || ''}</span></button></div>
              <div className="flex-1"><button className={nav(main === 'recipes')} onClick={() => setMain('recipes')}>Film recipes<span className="num text-dim max-lg:hidden">{RECIPES.length}</span></button></div>
            </nav>
            <div className="max-lg:hidden">
              <h2 className="mt-5 px-3 text-dim">Editing directions</h2>
              <div className="mt-1 space-y-0.5">
                <button className={nav(active === NONE && !gallery)} aria-pressed={active === NONE} onClick={() => { open(NONE); setTab('adjust') }}>My own edit</button>
                {directions.map((d, i) => (
                  <button key={d.reference_id} className={nav(active === d.reference_id && !gallery)} aria-pressed={active === d.reference_id} onClick={() => { open(d.reference_id); setTab('reference') }}>
                    <span className="flex min-w-0 items-center gap-2"><img src={refs.find((r) => r.id === d.reference_id)?.url} alt="" className="size-9 shrink-0 object-cover" /><span className="min-w-0"><span className="block truncate">{label(d)}</span><span className="block text-dim">Reference {'ABCDEFGHIJKLMNOPQR'[i]}</span></span></span>
                  </button>
                ))}
                {recipe && <button className={nav(!gallery)} aria-pressed onClick={() => { setMain('photo'); setTab('reference') }}><span className="min-w-0"><span className="block truncate">{recipe.name}</span><span className="block text-dim">{recipe.url ? 'Film recipe' : 'Film simulation'}</span></span></button>}
                {creating && <div className="px-3 py-1"><Busy>Creating…</Busy></div>}
                {!directions.length && !creating && <p className="px-3 pt-1 text-dim">Add a reference photo and its look appears here.</p>}
              </div>
            </div>
          </div>
        </aside>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {main === 'recipes' ? <Recipes key={photo.id} photo={photo.url} film={photo.film} active={active} onPick={applyRecipe} onShow={() => setMain('photo')} /> : main === 'references' ? (
            <References keep={keepPicking} onShow={(id) => { open(id); setTab('reference') }} refs={refs} done={directions.map((d) => d.reference_id)} queries={analysis?.search_queries ?? []} thinking={!!busy.analysis} error={errors.refs ?? ''} working={creating} selected={refId}
              onAdd={addRefs} onOpen={(id) => { setRefId(id); if (recipe) setActive(NONE); setTab('reference') }} onRemove={dropRef} onCreate={() => create(refs.filter((r) => !directions.some((d) => d.reference_id === r.id)))} />
          ) : <>
            <div className="flex h-10 shrink-0 items-center justify-between gap-1 bg-panel px-2">
              <Segments label="View" value={view} options={VIEWS} onChange={setView} />
              <div className="flex items-center">
                <button className="icon-btn max-sm:hidden" aria-label="Hold to see the original" title="Hold to see the original (B)" aria-pressed={peek} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setPeek(true) }} onPointerUp={() => setPeek(false)} onPointerCancel={() => setPeek(false)}
                  onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') setPeek(true) }} onKeyUp={() => setPeek(false)} onBlur={() => setPeek(false)}><Icon name="eye" /></button>
                {layer && zoom.z > 1 && <IconButton icon="hand" label="Hand: move the photo" keys="H" aria-pressed={hand} onClick={() => setHand(!hand)} />}
                <span className="flex items-center max-sm:hidden"><IconButton icon="minus" label="Zoom out" keys="−" disabled={zoom.z === 1} onClick={() => zoomBy(1 / 1.4)} />
                  <button className="narrow num w-11 rounded-[5px] py-1.5 text-center text-dim hover:text-ink" title="Fit the photo (0). Zoom shows a 1600 pixel preview; the export uses the full photo." aria-label={zoom.z === 1 ? 'Photo fits the viewer' : 'Fit the photo'} onClick={() => setZoom(FIT)}>{zoom.z === 1 ? 'Fit' : `${zoom.z.toFixed(1)}×`}</button>
                  <IconButton icon="plus" label="Zoom in" keys="+" disabled={zoom.z >= 8} onClick={() => zoomBy(1.4)} /></span>
                <IconButton icon={focus ? 'exit' : 'focus'} label={focus ? 'Leave focus view' : 'Focus view'} keys="F" onClick={() => enterFocus(!focus)} />
              </div>
            </div>
            <div className="shrink-0 border-t border-line bg-panel px-2 py-1 empty:hidden"><RawSwitch raw={raw} /></div>
            {renderError && <div className="bg-stage px-4 py-2"><Notice bad>{renderError}</Notice></div>}
            <div className="min-h-0 flex-1 bg-stage p-3 max-sm:p-1.5 lg:p-5"><Stage photo={photo} reference={reference} referenceSrc={reference?.url ?? ''} view={peek && view !== 'side' ? 'original' : view} original={original} edited={edited} layer={layer} zoom={zoom} onZoom={setZoom} hand={hand} toast={toast} /></div>
            <Strip photo={photo} looks={looks} active={active} fresh={untouched && !directions.length} busy={creating} onPick={pick} onAll={() => setMain('recipes')} />
          </>}
        </main>

        <aside className={`dock relative flex min-w-0 flex-col border-line bg-panel max-lg:border-t lg:border-l ${!right || focus || gallery ? 'max-lg:hidden' : ''}`} data-on={right && !focus} inert={!right || focus}>
          <div role="separator" aria-orientation="vertical" aria-label="Width of the right panel" aria-valuenow={dock ?? undefined} tabIndex={0} title="Drag to resize. Double-click to reset." className={`absolute inset-y-0 left-0 z-20 w-1.5 !min-w-0 cursor-col-resize touch-none transition-colors hover:bg-powder/50 max-lg:hidden ${dragging ? 'bg-powder/50' : ''}`} {...grip}
            onKeyDown={(e) => { const d = { ArrowLeft: 24, ArrowRight: -24 }[e.key]; if (d) { e.preventDefault(); grow(e.currentTarget.parentElement!.offsetWidth + d) } }} />
          <div className="flex min-h-0 flex-1 flex-col sm:max-lg:flex-row">
            {scope && <div className="shrink-0 border-line max-lg:border-b sm:max-lg:w-[250px] sm:max-lg:border-r sm:max-lg:border-b-0 lg:border-b"><Scope now={pixels} was={before} /></div>}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div className="relative flex shrink-0 border-b border-line" role="tablist" aria-label="Details">
                {tabs.map(([t, n]) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => showTab(t)} className={`flex-1 py-2.5 transition-colors focus-visible:outline-offset-[-2px] ${tab === t ? '' : 'text-dim hover:text-ink'}`}>{n}</button>)}
                <span aria-hidden className="absolute bottom-[-1px] left-0 h-0.5 w-1/4 bg-powder transition-transform duration-200" style={{ transform: `translateX(${tabs.findIndex(([t]) => t === tab) * 100}%)` }} />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4" role="tabpanel"><div key={tab} className="rise">
                {tab === 'analysis' && <AnalysisPanel photo={photo} film={photo.film && filmName(photo.film)} analysis={analysis} busy={!!busy.analysis} error={errors.analysis ?? ''} onRun={() => analyse(photo)} onSearch={() => setMain('references')} />}
                {tab === 'reference' && recipe && <RecipePanel recipe={recipe} shotOn={photo.film} grain={grain} onGrain={setGrain} onAdjust={() => { setMain('photo'); setTab('adjust') }} />}
                {tab === 'reference' && !recipe && <ReferencePanel reference={reference} direction={directions.find((d) => d.reference_id === refId) ?? null} own={photo.measured.palette} busy={!!busy[`dir-${refId}`]} error={errors[`dir-${refId}`] ?? ''} onRun={() => reference && create([reference])} onAdjust={() => { if (refId) open(refId); setTab('adjust') }} />}
                {tab === 'adjust' && <Adjust config={config} bins={before?.bins} onChange={change} clear={untouched} onClear={() => change(neutral())} proposalName={recipe ? 'recipe' : 'AI edit'} onProposal={recipe ? () => change({ ...recipeConfig(recipe, photo.film, grain), masks: cfg.masks }) : proposal && (() => change({ ...proposal.config, masks: cfg.masks }))} atProposal={atStart} />}
                {tab === 'masks' && <>
                  {mask && view !== 'edited' && <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><span className="text-dim">Masks are drawn in the Edited view.</span><button className="btn" onClick={() => setView('edited')}>Show mask tools</button></div>}
                  <MaskPanel masks={cfg.masks} selected={mask?.id ?? null} show={showMask} brush={brush} onShow={setShowMask} onBrush={setBrush} onSelect={setMaskId} onChange={(masks) => change({ ...cfg, masks })} />
                </>}
              </div></div>
            </div>
          </div>
        </aside>
      </div>
      {!focus && (shots.length > 1 || adding) && <Roll shots={shots} open={photo.id} opening={opening} live={cfg === blank ? undefined : refilm({ [active]: cfg }, photo.film, shots.find((x) => x.id === photo.id)?.film ?? null)[active]} marked={marked} adding={adding} applied={applied.length} canApply={!untouched} onOpen={openShot} onMark={setMarked} onRemove={removeShots} onAdd={() => input.current?.click()} onApply={applyToOthers} onUndo={undoApply} />}
      {video}{motion}{bottom}{dropping}{dialog}
    </div>
  )
}

const STEPS: [string, string][] = [['Open photos', 'M6 8h48v26H6zM6 27l13-11 11 9 8-6 16 13'], ['Choose a look', 'M4 13h15v16H4zM41 13h15v16H41zM22.500 13h15v16h-15z'], ['Fine-tune', 'M8 12h44M8 21h44M8 30h44M20 8v8M38 17v8M27 26v8'], ['Export', 'M30 7v20M22 20l8 8 8-8M12 29v6h36v-6']]
/** Empty state: a contact sheet with the first frame marked, because that is the step to do now. */
function Start({ over, uploading, error, onOpen }: { over: boolean; uploading: boolean; error?: string; onOpen: () => void }) {
  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <button onClick={onOpen} disabled={uploading} className={`flex min-h-52 flex-1 flex-col items-center justify-center px-6 text-center transition-colors focus-visible:outline-offset-[-6px] disabled:opacity-100 ${over ? 'bg-[#3a3a3a]' : 'bg-stage hover:bg-[#2f2f2f]'}`}>
        <span className="text-4xl font-semibold tracking-tight [font-stretch:88%] sm:text-6xl">{uploading ? 'Opening your photos…' : over ? 'Let go to open' : 'Drop your photos here'}</span>
        {uploading ? <span className="busy-bar mt-6 w-60" /> : <span className="mt-4 max-w-lg text-base text-balance text-[#bdbdbd]">or click to choose one or several. Fujifilm RAF, JPG, PNG or WebP. Your files stay in this browser; a smaller copy of each photo you open goes to Claude for the analysis.</span>}
      </button>
      {error && <div className="bg-stage px-5 pb-4"><Notice bad>{error}</Notice></div>}
      <ol className="grid shrink-0 grid-cols-4 gap-2 border-t border-line bg-raven p-3 sm:gap-4 sm:p-5">
        {STEPS.map(([n, d], i) => (
          <li key={n} className="mx-auto w-full max-w-64"><span className="relative block aspect-[3/2] bg-panel"><svg viewBox="0 0 60 42" className="size-full" fill="none" stroke={i ? '#8a8a8a' : 'var(--color-ink)'} strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>{!i && <Pencil />}</span>
            <span className={`mt-2 block text-center max-sm:text-[13px] max-sm:leading-tight ${i ? 'text-dim' : 'font-semibold'}`}>{i + 1}. {n}</span></li>
        ))}
      </ol>
    </main>
  )
}

const slug = (t: string) => t.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
function ExportBar({ photo, config, label, untouched, shots, marked, current }: { photo: Photo; config: Config; label: string; untouched: boolean; shots: Shot[]; marked: string[]; current: () => Shot[] }) {
  const [format, setFormat] = useState<'jpg' | 'png'>('jpg')
  const [quality, setQuality] = useState(95)
  const [many, setMany] = useState(marked.length > 1)
  const [state, setState] = useState<{ busy?: string; error?: string; done?: string }>({}), stop = useRef(false)
  useEffect(() => () => { stop.current = true }, [])
  const count = marked.length || shots.length
  async function go() {
    stop.current = false
    setState({ busy: 'Exporting, a few seconds…' })
    try {
      const type = format === 'jpg' ? 'image/jpeg' : 'image/png', downloads = await downloadsReady
      if (!downloads) throw new Error('Saving files is not available in this view. Open the page on claude.ai in a browser.')
      const base = (n: string) => slug(n.replace(/\.[^.]+$/, '')) || 'photo'
      if (many && shots.length > 1) {
        const list = current().filter((x) => !marked.length || marked.includes(x.id)), files: { name: string; data: Blob }[] = [], failed: string[] = [], jpeg: string[] = [], used = new Set<string>()
        for (const [i, x] of list.entries()) {
          if (stop.current) return
          setState({ busy: `Exporting ${i + 1} of ${list.length}…` })
          try {
            const { data, camera } = await finishShot(x, type, quality / 100), look = x.work.active.startsWith('r:') ? slug(x.work.active.slice(2)).toLowerCase() : x.work.edits[x.work.active] ? 'edited' : 'original'
            let name = `${base(x.name)}_${look}`
            for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base(x.name)}-${n}_${look}`
            if (camera) jpeg.push(x.name)
            used.add(name.toLowerCase()); files.push({ name: `${name}.${format}`, data })
          } catch { failed.push(x.name) }
        }
        if (stop.current) return
        if (!files.length) throw new Error('None of these photos could be exported. Try again with fewer photos.')
        setState({ busy: 'Putting them in one ZIP…' })
        await downloads.save({ filename: `photos_${files.length}.zip`, data: await zip(files) })
        const lost = [failed.length ? `These could not be exported: ${failed.join(', ')}.` : '', jpeg.length ? `The RAW could not be developed for ${jpeg.join(', ')}, so the camera JPEG was used.` : ''].filter(Boolean).join(' ')
        return setState(lost ? { error: `Saved ${files.length} photos. ${lost}` } : { done: `Saved ${files.length} photos in photos_${files.length}.zip.` })
      }
      const blob = await run<Blob>('export', { config, type, quality: quality / 100 })
      const filename = `${base(photo.name)}_${slug(label).toLowerCase().slice(0, 40) || 'edited'}.${format}`
      await downloads.save({ filename, data: format === 'jpg' ? withExif(blob, photo.segment) : blob })
      setState({ done: `Saved ${filename}.` })
    } catch (e) {
      const code = (e as { code?: string }).code
      setState(code === 'declined' ? {} : { error: code ? 'The file could not be saved. Try again, or open this page in a browser.' : (e as Error).message })
    }
  }
  return (
    <div className="rise absolute top-full right-2 z-40 mt-1 w-[min(20rem,calc(100vw-1rem))] rounded-lg border border-line bg-panel p-4 shadow-[0_12px_32px_rgb(0_0_0/0.5)]" role="group" aria-label="Export options">
      {shots.length > 1 && <fieldset disabled={!!state.busy} className="mb-3 space-y-1.5 border-b border-line pb-3"><legend className="sr-only">Which photos</legend>
        <label className="flex items-center gap-1.5"><input type="radio" name="which" className="accent-powder" checked={!many} onChange={() => setMany(false)} />This photo</label>
        <label className="flex items-center gap-1.5"><input type="radio" name="which" className="accent-powder" checked={many} onChange={() => setMany(true)} />{marked.length ? `${count} selected, in a ZIP` : `All ${count} photos, in a ZIP`}</label></fieldset>}
      <fieldset className="flex items-center gap-5"><legend className="sr-only">Format</legend>{(['jpg', 'png'] as const).map((f) => <label key={f} className="flex items-center gap-1.5"><input type="radio" name="format" className="accent-powder" checked={format === f} onChange={() => setFormat(f)} />{f.toUpperCase()}</label>)}{!(many && shots.length > 1) && <span className="num ml-auto text-dim">{photo.width} × {photo.height}</span>}</fieldset>
      {format === 'jpg' && <label className="mt-3 flex items-center gap-3">Quality<input type="range" className="range" min={60} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} /><span className="num w-7 text-right">{quality}</span></label>}
      <button className="btn-main mt-4 w-full" disabled={!!state.busy} onClick={go}>{state.busy ?? `Export ${format.toUpperCase()}`}</button>
      {state.busy && <div className="busy-bar mt-3" />}
      {(state.done || state.error || (untouched && !many)) && <p role="status" className={`mt-3 ${state.error ? 'text-pop' : 'text-dim'}`}>{state.error || state.done || 'No edits yet: this exports a copy that looks like the original.'}</p>}
    </div>
  )
}
