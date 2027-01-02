import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import Adjust from './Adjust'
import { EDIT_STEPS, Steps } from './art'
import { Logo, Head, Icon, IconButton, Shortcuts, Side, Spaces, Tabs, type Space, VERSION } from './chrome'
import { glowFromMask, MAX_REFS, neutral, same } from './config'
import HarmonyBar from './HarmonyBar'
import { CurveBar, MaskBar, Tune, TOOLS, type Tool } from './Dock'
import { RefStrip, Strip, recipeLooks, type Look } from './Looks'
import { canSave, hasAI, loose, plain, PUBLIC, save, saveCube, useAI } from './open'
import { calm, narrow, nudge, PencilLayer } from './pencil'
import { AnalysisPanel, ReferencePanel } from './Panels'
import Recipes, { RecipePanel } from './Recipes'
import { filmName, GRAIN, recipeConfig, RECIPES, SIMS, type Recipe } from './recipeData'
import Roll, { finishShot, freshWork, geoFor, MAX_SHOTS, shotFrom, type Shot, type Work } from './Roll'
import { zip } from './zip'
import RawSwitch, { refilm, useRaw } from './RawSwitch'
import References from './References'
import { analyse as askAnalysis, extras, readStyle, desktopReady } from './claude'
import { run } from './engineClient'
import { isRaf, readExif, withExif } from './exif'
import { MaskLayer, MaskPanel, type Brush } from './Masks'
import Scope, { usePixels } from './Scope'
import Stage, { FIT, useEdited, zoomBy, type View, type Zoom } from './Stage'
import { Notice } from './ui'
import { useHistory } from './useHistory'
import { isLoaded } from './ai/net'
import { erase, patches, type Kind, type Spot } from './erase'
import { ACCEPT, isRaw, opens, pictureOf } from './files'
import { changes, outSize, plainGeo, type Geo, type Mode } from './geo'
import { byHand, chosen, findLens, fromRaf, lensBase, type Known } from './lens'
import { sizeInExif } from './raw'
import { keep, keepMine, readFile, readKept, readMine, type Kept, type Mine } from './store'
import { CropBar, CropLayer, CropTools, LensBar, LensSheet, RemoveBar, RemoveLayer, SaveSheet } from './Tools'
import MotionEditor from './motion/MotionEditor'
import type { Incoming, Job } from './motion/session'
import VideoEditor from './video/VideoEditor'
import Grade from './grade/Grade'
import VideoStart from './grade/VideoStart'
import type { Analysis, Config, Direction, Mask, Measured, Photo, Reading, Reference, Report } from './types'

const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const NONE = 'own'
const VIEWS: View[] = ['compare', 'original', 'edited', 'side']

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
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [refs, setRefs] = useState<Reference[]>([])
  const [directions, setDirections] = useState<Direction[]>([])
  const [refId, setRefId] = useState<string | null>(null)
  const [active, setActive] = useState(NONE)
  const [edits, setEdits] = useState<Record<string, Config>>({})
  const [main, setMain] = useState<'photo' | 'references' | 'recipes'>('photo')
  const [view, setView] = useState<View>('edited')
  const [tool, setTool] = useState<Tool>('Looks'), [side, setSide] = useState<'' | 'analysis' | 'detail'>('')
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [exporting, setExporting] = useState(false)
  const [over, setOver] = useState(false)
  const [maskId, setMaskId] = useState<string | null>(null)
  const [showMask, setShowMask] = useState(true)
  const [brush, setBrush] = useState<Brush>({ on: false, size: 0.06, feather: 60, erase: false, snap: false, edit: false, take: false })
  const [space, setSpace] = useState<Space>('photo'), [visited, setVisited] = useState(false), [moved, setMoved] = useState(false), [job, setJob] = useState<Job | null>(null), [incoming, setIncoming] = useState<Incoming | null>(null)
  const [doing, setDoing] = useState<'' | 'clip' | 'reel'>(''), [clip, setClip] = useState<File | null>(null), [clipBad, setClipBad] = useState('')
  const [focus, setFocus] = useState(false), [scope, setScope] = useState(false), [home, setHome] = useState(false), [fly, setFly] = useState('')
  const [exported, setExported] = useState<string[]>([])
  const [zoom, setZoom] = useState<Zoom>(FIT), [hand, setHand] = useState(false), [peek, setPeek] = useState(false)
  const ai = useAI(), [help, setHelp] = useState(false), [toast, setToast] = useState<{ n: number; text: string } | null>(null)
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
  const [glowing, setGlowing] = useState(false), [bare, setBare] = useState(false)
  const drawn = useMemo(() => (bare ? { ...cfg, glow: { ...cfg.glow, on: false } } : cfg), [cfg, bare])
  const [geo, setGeo] = useState<Geo>(plainGeo), [turnBy, setTurnBy] = useState('angle'), [turning, setTurning] = useState(false), turnEnd = useRef(0)
  const frameIt = (g: Geo) => { if (g.angle !== geo.angle || g.vertical !== geo.vertical || g.horizontal !== geo.horizontal) { setTurning(true); clearTimeout(turnEnd.current); turnEnd.current = window.setTimeout(() => setTurning(false), 700) } setGeo(g) }
  const [spots, setSpots] = useState<Spot[]>([]), [wipe, setWipe] = useState(0.075), [spotId, setSpotId] = useState(''), [erasing, setErasing] = useState('')
  const [mine, setMine] = useState<Mine[]>([]), [keeping, setKeeping] = useState(false), [lensKnob, setLensKnob] = useState('distortion'), [choosing, setChoosing] = useState(false), [guess, setGuess] = useState<Known | null>(null)
  const [past, setPast] = useState<Kept | null>(null), [saved, setSaved] = useState<boolean | undefined>(undefined)
  const rawOn = raw.state.status === 'ready' && raw.state.on, kind: Kind = rawOn ? 'raw' : 'jpeg', bent = geoFor(geo, !!photo?.raf, rawOn), mode: Mode = tool === 'Crop' ? 'whole' : tool === 'Masks' || tool === 'Remove' ? 'flat' : 'crop'
  const { edited, original, error: renderError } = useEdited(photo, drawn, untouched, bent, mode)

  const whole = mode === 'whole', pr = photo ? photo.width / photo.height : 1, full = photo ? outSize(photo.width, photo.height, bent, 'whole') : [1, 1] as [number, number], size = photo ? outSize(photo.width, photo.height, bent, mode) : full
  const framed = photo && { ...photo, width: size[0], height: size[1] }

  // Spots: whatever is wanted on the photo is painted if it was not yet, and then laid on it. Undo and the switch between RAW and JPEG come here too.
  const laid = useRef(new Map<string, string>()), chain = useRef<Promise<unknown>>(Promise.resolve()), nowSpots = useRef(spots), nowKind = useRef(kind); nowSpots.current = spots; nowKind.current = kind
  const sign = (l: Spot[], k: Kind) => l.filter((x) => x.on).map((x) => x.id + (x.patch[k] ? '' : '?')).join()
  useEffect(() => {
    if (!photo) return
    const id = photo.id, at = id + kind
    if ((laid.current.get(at) ?? '') === sign(spots, kind)) return
    chain.current = chain.current.catch(() => {}).then(async () => {
      const here = () => current.current === id && nowKind.current === kind && !busyOpening.current
      if (!here() || (laid.current.get(at) ?? '') === sign(nowSpots.current, kind)) return
      let list = nowSpots.current
      try {
        for (const s of list) {
          if (!s.on || s.patch[kind]) continue
          setErasing(isLoaded('fill') ? 'Removing…' : 'Loading the brush, first time only…')
          const before = list.slice(0, list.indexOf(s)), done = await erase(id, kind, photo.width, photo.height, s, patches(before, kind))
          if (!here()) return
          const put = (l: Spot[]) => (done ? l.map((x) => (x.id === s.id ? { ...x, thumb: x.thumb || done.thumb, patch: { ...x.patch, [kind]: done.patch } } : x)) : l.filter((x) => x.id !== s.id))
          list = put(list); setSpots(put)
        }
      } catch (e) { say((e as Error).message); setSpots((l) => l.filter((x) => Object.keys(x.patch).length)); list = list.filter((x) => Object.keys(x.patch).length) } finally { setErasing('') }
      if (!here()) return
      const r = await run<{ width: number; height: number; measured: Measured; blob: Blob }>('spots', { kind, spots: patches(list, kind) }).catch(() => null)
      if (!r || current.current !== id) return
      laid.current.set(at, sign(list, kind))
      setPhoto((p) => (p?.id === id && nowKind.current === kind ? { ...p, ...r, url: URL.createObjectURL(r.blob) } : p))
      const { blob } = await run<{ blob: Blob }>('look', { file: r.blob, config: null, size: 480 })
      setShots((l) => l.map((x) => (x.id === id ? { ...x, small: blob, url: URL.createObjectURL(blob) } : x)))
    })
  }, [photo?.id, kind, spots])

  // The lens of a JPEG is only looked up when the tool is opened. The last lens chosen by hand is offered for photos that do not name one.
  useEffect(() => {
    if (tool !== 'Lens' || !photo) return
    let gone = false
    setGuess(null)
    const last = () => { try { return localStorage.getItem('last-lens') } catch { return null } }
    ;(async () => { const l = photo.shot.lens ? await findLens(photo.shot) : (await lensBase()).lenses.find((x) => x.n === last()) ?? null; if (!gone) setGuess(l) })().catch(() => {})
    return () => { gone = true }
  }, [tool, photo?.id])
  async function useLens(l: Known | null) {
    setChoosing(false)
    if (!photo) return
    if (!l) return setGeo({ ...geo, lens: { ...byHand(), looked: true } })
    if (!photo.shot.lens) try { localStorage.setItem('last-lens', l.n) } catch { /* private window */ }
    const id = photo.id, lens = await chosen(l, photo.shot, geo.lens, !!photo.shot.lens && l === guess)
    if (current.current === id) setGeo((g) => ({ ...g, lens: { ...lens, looked: true } }))
  }

  // Saving by itself, a moment after the last change.
  const keepable = useRef(false); if (photo) keepable.current = true
  useEffect(() => { readMine().then((m) => m.length && setMine((x) => (x.length ? x : m))); readKept().then(setPast) }, [])
  useEffect(() => {
    if (!keepable.current) return
    setSaved((v) => (v === undefined ? v : false))
    const t = setTimeout(async () => {
      const w = latest.current(), open = shown.current?.id ?? null
      try {
        await keep({ v: 1, at: Date.now(), open, hand: '', shots: roll.current.map(({ id, name, film, small, work }) => ({ id, name, film, small, work: id === open && w ? w : work })), refs: refs.map(({ id, name, blob, width, height, measured }) => ({ id, name, blob, width, height, measured })) }, new Map(roll.current.map((x) => [x.id, x.file])), mine)
        setSaved(true)
      } catch { setSaved(undefined); if (!warned.current) { warned.current = true; say('This browser has no room to save your work') } }
    }, 900)
    return () => clearTimeout(t)
  }, [edits, active, geo, spots, shots, mine, refs, directions, analysis, maskId, photo?.id, raw.state.on])
  const warned = useRef(false)
  async function resume() {
    const k = past
    if (!k) return
    setAdding({ done: 0, of: k.shots.length })
    const list: Shot[] = []
    for (const s of k.shots) { const file = await readFile(s.id).catch(() => undefined); if (file) list.push({ ...s, file, url: URL.createObjectURL(s.small), work: { ...freshWork(), ...s.work } }); setAdding((a) => a && { ...a, done: a.done + 1 }) }
    for (const r of k.refs) try { await run('reference', { file: r.blob, id: r.id }); setRefs((x) => [...x, { ...r, url: URL.createObjectURL(r.blob) }]) } catch { /* that reference is left out */ }
    setAdding(null)
    if (!list.length) { setPast(null); return setErrors((e) => ({ ...e, upload: 'The saved photos are no longer in this browser. Open them again.' })) }
    setShots(() => list)
    await openShot(list.some((x) => x.id === k.open) ? k.open! : list[0].id)
    if (current.current) setFly(newest.current)
  }
  function keepLook(name: string) {
    const id = 'm:' + crypto.randomUUID(), c = { ...structuredClone(cfg), masks: [] }
    setMine((m) => [{ id, name, config: c }, ...m]); setEdits((e) => ({ ...e, [id]: { ...c, masks: cfg.masks } })); setActive(id); setKeeping(false); setTool('Looks'); say('Look saved')
  }
  const own = mine.find((m) => m.id === active)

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
    if (!hasAI()) return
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
    return s ? { analysis, directions, refId, active, edits: refilm(edits, photo.film, s.film), maskId, jpeg: raw.state.status === 'ready' && !raw.state.on, geo, spots } : null
  }
  const latest = useRef(working), shown = useRef(photo); latest.current = working; shown.current = photo
  const store = () => { const id = shown.current?.id, w = latest.current(); if (id && w) setShots((l) => l.map((x) => (x.id === id ? { ...x, work: w } : x))) }

  const busyOpening = useRef(false), newest = useRef('')
  async function openShot(id: string, keep = true) {
    const s = roll.current.find((x) => x.id === id)
    if (!s || busyOpening.current || id === current.current) return
    busyOpening.current = true; setOpening(id)
    try {
      const raf = isRaw(s.file), pic = await pictureOf(s.file), had = s.work
      raw.cancel()
      const [exif, { developed, ...r }] = await Promise.all([readExif(pic), run<{ width: number; height: number; measured: Measured; blob: Blob; developed: boolean }>('load', { file: pic, id, spots: { jpeg: patches(had.spots, 'jpeg'), raw: patches(had.spots, 'raw') } })])
      let lens = had.geo.lens
      if (raf && !lens.looked) {
        lens = { ...lens, looked: true }
        const own = isRaf(s.file) ? await fromRaf(s.file) : null
        if (own) lens = { ...lens, on: true, from: 'camera', found: true, name: exif.shot.lens || `The lens of your ${exif.shot.camera || 'camera'}`, profile: own }
        else try { const l = await findLens(exif.shot); if (l) lens = { ...(await chosen(l, exif.shot, lens, true)), looked: true } } catch { /* without the list the lens can still be set later */ }
      }
      const from = shown.current, was = from && roll.current.find((x) => x.id === from.id)
      if (was && keep) { store(); remap.current((e) => refilm(e, from.film, was.film)) }
      const old = from?.url
      if (old) setTimeout(() => URL.revokeObjectURL(old), 2000)
      const p: Photo = { id, name: s.name, format: (/\.(\w+)$/.exec(s.name)?.[1] ?? s.file.type.split('/')[1]).toUpperCase().replace('JPEG', 'JPG'), raf, bytes: s.file.size, exif: exif.info, segment: exif.segment, shot: exif.shot, film: exif.film, ...r, url: URL.createObjectURL(r.blob) }
      const w = roll.current.find((x) => x.id === id)!.work
      current.current = id; visit.current++; newest.current = p.url
      setPhoto(p); setAnalysis(w.analysis); setDirections(w.directions); setRefId(w.refId); setActive(w.active); setEdits(w.edits); setGeo({ ...w.geo, lens }); setSpots(w.spots); setSpotId(''); laid.current.set(id + 'jpeg', sign(w.spots, 'jpeg')); if (developed) laid.current.set(id + 'raw', sign(w.spots, 'raw')); else laid.current.delete(id + 'raw'); setMaskId(w.maskId); setBrush((b) => ({ ...b, on: false, edit: false, take: false }))
      setBusy({}); setErrors({}); setExporting(false); setApplied([])
      if (raf) raw.start(s.file, pic, p, developed, !w.jpeg); else raw.stop()
      if (!w.analysis && !PUBLIC) analyse(p)
    } catch (e) { setErrors((x) => ({ ...x, upload: `${s.name}: ${(e as Error).message}` })) } finally { busyOpening.current = false; setOpening('') }
  }
  /** Adds photos to the roll and opens the first new one. The others follow while you work. */
  async function add(files: File[]) {
    if (!files.length) return
    const good = files.filter(opens), fit = good.slice(0, MAX_SHOTS - roll.current.length), bad: string[] = files.filter((f) => !good.includes(f)).map((f) => f.name || 'A file')
    let note = '', first = true
    setErrors((e) => ({ ...e, upload: '' }))
    if (fit.length) setAdding((a) => ({ done: a?.done ?? 0, of: (a?.of ?? 0) + fit.length }))
    for (const f of fit) {
      try {
        const s = await shotFrom(f)
        setShots((l) => [...l, s])
        if (first) { first = false; const begin = !current.current; if (begin) setMain('photo'); setHome(false); await openShot(s.id); if (begin && spaceRef.current === 'photo') setFly(newest.current) }
      } catch (e) { bad.push(f.name); note = (e as Error).message }
      setAdding((a) => (a && a.done + 1 < a.of ? { ...a, done: a.done + 1 } : null))
    }
    const text = [bad.length === 1 && files.length === 1 ? note || 'Use a JPG, PNG, WebP, HEIC or RAW file.' : bad.length ? `${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` and ${bad.length - 3} more` : ''} could not be opened. Use JPG, PNG, WebP, HEIC or RAW files.` : '', good.length > fit.length ? `Up to ${MAX_SHOTS} photos fit at a time, so ${good.length - fit.length} were left out.` : ''].filter(Boolean).join(' ')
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
    setSide(''); setTool('Looks'); setPhoto(null); setAnalysis(null); setRefs([]); setDirections([]); setRefId(null); setActive(NONE); setEdits({}); setGeo(plainGeo()); setSpots([]); setMain('photo'); setBusy({}); setErrors({}); setExporting(false); setMaskId(null)
  }
  /** Copies the look on screen to the other photos, or to the selected ones. Masks stay where they are: they were drawn for one photo. */
  function applyToOthers() {
    if (!photo) return
    const key = /^[rm]:/.test(active) ? active : NONE, to = roll.current.filter((x) => x.id !== photo.id && (!marked.length || marked.includes(x.id)))
    setApplied(to.map(({ id, work }) => ({ id, work })))
    setShots((l) => l.map((x) => {
      if (!to.includes(x)) return x
      const w = x.work, keep = Object.fromEntries(Object.entries(w.edits).filter(([k]) => !/^[rm]:/.test(k) || k === key))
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
        if (visit.current === seen) { setRefId(id); setTool('References') }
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
      if (first) { setRefId(r.id); setTool('References'); setActive((a) => (a.startsWith('r:') ? NONE : a)) }
      await task(`dir-${r.id}`, async () => {
        let reading: Reading | null = null, ai_error = ''
        try { reading = await readStyle(photo.blob, r.blob, photo.measured, r.measured) } catch (e) { ai_error = PUBLIC && plain ? '' : PUBLIC && !hasAI() ? 'Open this page while signed in to Claude to add that.' : (e as Error).message }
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
  const noteGrain = (v: number) => { keepGrain(v); try { localStorage.setItem('recipe-grain', String(v)) } catch { /* private window: it lasts until the page closes */ } }
  const setGrain = (v: number) => {
    noteGrain(v)
    if (recipe && photo) change({ ...cfg, grain: recipeConfig(recipe, photo.film, v).grain })
  }
  const mask = cfg.masks.find((m) => m.id === maskId) ?? null
  const setMask = (m: Mask) => setEdits((e) => { const c = e[active] ?? neutral(); return { ...e, [active]: { ...c, masks: c.masks.map((x) => (x.id === m.id ? m : x)) } } })
  function applyRecipe(r: Recipe, stay?: boolean) {
    if (!photo) return
    const key = 'r:' + r.name
    setEdits((e) => { const keep = Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('r:') || k === active)); return { ...keep, [key]: { ...recipeConfig(r, photo.film, grain), masks: e[active]?.masks ?? [] } } })
    setActive(key); if (!stay) setTool('Looks')
  }
  const spaceRef = useRef(space); spaceRef.current = space
  const pasted = useRef<(f: File[]) => void>(() => {})
  pasted.current = (f) => (photo ? addRefs(f) : add(f))
  useEffect(() => {
    const on = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length && spaceRef.current === 'photo') { e.preventDefault(); pasted.current(f) } }
    addEventListener('paste', on)
    return () => removeEventListener('paste', on)
  }, [])
  const open = (id: string) => { setActive(id); if (id !== NONE && !/^[rm]:/.test(id)) setRefId(id); setMain('photo') }
  const change = (c: Config) => setEdits((e) => ({ ...e, [active]: c }))
  const dropProps = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true) },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) },
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files]; setSpace('photo'); if (space !== 'photo' || !photo || main !== 'references') add(f) /* References takes its own drops */ },
  }
  const creating = Object.entries(busy).some(([k, v]) => k.startsWith('dir-') && v)
  const label = (d: Direction) => d.reading?.style_label || 'Measured match'
  const file = <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" aria-label="Choose a photo" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = '' }} />

  // Undo, looks, scopes and shortcuts
  const say = (text: string) => setToast((t) => ({ n: (t?.n ?? 0) + 1, text }))
  const history = useHistory(photo?.id ?? '', { edits, active, geo, spots }, (s) => {
    setGeo(s.geo); setSpots((now) => s.spots.map((x) => { const n = now.find((y) => y.id === x.id); return n ? { ...n, on: x.on } : x })); setSpotId('')
    const known = s.active === NONE || /^[rm]:/.test(s.active) || refs.some((r) => r.id === s.active)
    setEdits(s.edits); setActive(known ? s.active : NONE)
    if (known && refs.some((r) => r.id === s.active)) setRefId(s.active)
  })
  remap.current = history.remap
  const undo = () => history.undo() && say('Undone'), redo = () => history.redo() && say('Redone')
  const looks = useMemo<Look[]>(() => photo ? [
    { id: NONE, name: !edits[NONE] || same(edits[NONE], blank) ? 'Original' : 'My own edit', group: 'Start', src: !edits[NONE] || same(edits[NONE], blank) ? photo.url : active === NONE ? edited : undefined, thumbKey: JSON.stringify(edits[NONE]), config: () => edits[NONE] },
    ...mine.map((m) => ({ id: m.id, name: m.name, group: 'My looks', config: () => m.config })),
    ...directions.map((d) => ({ id: d.reference_id, name: d.reading?.style_label || 'Measured match', group: 'References', config: () => ({ ...d.config, masks: [] }) })),
    ...recipeLooks(photo.film)] : [], [photo, directions, mine, edits[NONE], active, active === NONE && edited])
  const pick = (l: Look, strip?: boolean) => {
    if (strip && l.id === active && l.recipe) return setSide(side === 'detail' ? '' : 'detail')
    const m = mine.find((x) => x.id === l.id)
    if (m && l.id === active) return setSide(side === 'detail' ? '' : 'detail')
    if (m) { setEdits((e) => ({ ...e, [m.id]: { ...structuredClone(m.config), masks: e[active]?.masks ?? [] } })); setActive(m.id) } else if (l.recipe) applyRecipe(l.recipe, true); else open(l.id)
    setMain('photo')
    if (view === 'original') setView('edited')
    say(l.name)
  }
  const pickRef = (r: Reference) => {
    const d = directions.find((x) => x.reference_id === r.id)
    if (r.id === active || (r.id === refId && !d && !creating)) setSide(side === 'detail' && !narrow() ? '' : 'detail')
    setRefId(r.id)
    if (d) { if (active !== r.id) say(label(d)); open(r.id) } else if (!creating) create([r])
  }
  const before = usePixels(photo && (scope || tool === 'Harmony') && space === 'photo' ? original : ''), after = usePixels(photo && scope && space === 'photo' && !untouched ? edited : '')
  const pixels = untouched ? before : after ?? before
  const enterFocus = (on: boolean) => {
    setFocus(on)
    // The browser may refuse full screen inside a frame. The focus view works without it.
    try { if (on) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) } catch { /* not available */ }
  }
  useEffect(() => { const on = () => { if (!document.fullscreenElement) setFocus(false) }; document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on) }, [])
  useEffect(() => { setZoom(FIT); setHand(false) }, [photo?.id])
  const showTool = (t: Tool) => { setTool(t); setMain('photo'); if (['Crop', 'Remove', 'Masks'].includes(t)) setView('edited'); if (t === 'Crop' || t === 'Remove') setZoom(FIT); setSpotId('') }
  useEffect(nudge) // whatever was just drawn may have moved what the pencil is on
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const t = e.target as HTMLElement
    if (document.querySelector('dialog[open]') || t.closest?.('input:not([type=range]):not([type=checkbox]):not([type=radio]),textarea,[contenteditable]')) return
    const k = e.key.toLowerCase(), used = () => e.preventDefault()
    if (e.key === 'Escape') { if (exporting) setExporting(false); else if (main !== 'photo') setMain('photo'); else if (focus) enterFocus(false); else setSide(''); return }
    if (k === '?') { used(); return setHelp(true) }
    if (!photo || home || space !== 'photo') return
    if ((e.ctrlKey || e.metaKey) && !e.altKey) { if (k === 'z') { used(); if (e.shiftKey) redo(); else undo() } else if (k === 'y') { used(); redo() } return }
    if (e.altKey || t.closest?.('select')) return
    if (k === 'b' && !e.repeat) setPeek(true)
    else if (k === ']') setSide(side ? '' : 'detail')
    else if (main !== 'photo') return
    else if ('1234'.includes(k)) setView(VIEWS[Number(k) - 1])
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

  const go = (v: Space) => { setHome(false); setSpace(v); setExporting(false); if (v === 'video' && space === 'video') setDoing(''); if (v === 'motion') setMoved(true) }
  const spaces = <Spaces now={space} onGo={go} />, keysButton = <IconButton icon="keys" label="Keyboard shortcuts" keys="?" className="wide" onClick={() => setHelp(true)} />
  const dropping = over && photo && space === 'photo' && <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-black/60"><p className="rounded-full bg-powder px-8 py-4 text-2xl font-medium text-raven">{main === 'references' ? 'Drop to add a reference' : 'Drop to add photos'}</p></div>
  const dialog = help && <Shortcuts reel={space === 'video'} clip={space === 'video' && doing === 'clip'} onClose={() => setHelp(false)} />

  // The video workspace stays alive while you go back to the photo, so nothing in it is lost.
  const openPhoto = photo ? async () => new File([await run<Blob>('export', { config: cfg, type: 'image/jpeg', quality: 0.95, geo: bent })], photo.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : null
  const forOthers = async (id: string) => { store(); const x = roll.current.find((v) => v.id === id)!; if (id === current.current && openPhoto) return openPhoto(); return new File([(await finishShot(x, 'image/jpeg', 0.95)).data], x.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) }
  const video = visited && <VideoEditor key="video" back={<button className="quiet justify-self-end" onClick={() => setDoing('')}>All of Video</button>} spaces={spaces} keysButton={keysButton} shots={shots} fileOf={forOthers} shown={space === 'video' && doing === 'reel'} grain={grain} openPhoto={openPhoto} incoming={incoming} onAnimate={(j) => { setMoved(true); setJob(j); setSpace('motion') }} />
  const motion = moved && <MotionEditor key="motion" spaces={spaces} keysButton={keysButton} shots={shots} current={photo?.id ?? ''} fileOf={forOthers} onAdd={() => input.current?.click()} shown={space === 'motion'} job={job} openPhoto={openPhoto} onReel={(f, shot) => { setVisited(true); setIncoming({ file: f, shot }); setSpace('video'); setDoing('reel') }} />

  const openClip = (f: File) => { setClipBad(''); setClip(f); setDoing('clip') }
  const clips = <Fragment key="clips">
    {clip && <Grade key="clip" file={clip} shown={space === 'video' && doing === 'clip'} spaces={spaces} keysButton={keysButton} mine={mine} grain={grain} onGrain={noteGrain} onMine={(m) => { setMine(m); keepMine(m).catch(() => {}) }} onHome={() => setDoing('')} onOpen={openClip} onBad={(t) => { setClip(null); setClipBad(t); setDoing('') }} />}
    {space === 'video' && !doing && <VideoStart key="choose" spaces={spaces} error={clipBad} open={clip?.name} onBack={() => setDoing('clip')} onFile={openClip} onReel={() => { setVisited(true); setDoing('reel') }} />}</Fragment>
  const kept = !photo && past ? { pics: past.shots.slice(0, 5).map((x) => x.small), count: past.shots.length, at: past.at, onResume: resume, onFresh: () => setPast(null) } : undefined
  const start = space === 'photo' && (!photo || home || fly) && <Start key="start" kept={kept} over={over} adding={adding} error={errors.upload} spaces={spaces} back={photo ? () => setHome(false) : undefined} fly={fly} onGone={() => setFly('')} onOpen={() => input.current?.click()} />
  if (space !== 'photo' || !photo) return <div className="h-full" {...dropProps}>{file}{video}{clips}{motion}{start}{dialog}<PencilLayer key="pencil" /></div>

  const layer = tool === 'Masks' && view === 'edited' && mask && !peek ? <MaskLayer key={mask.id} mask={mask} ratio={photo.width / photo.height} show={showMask} brush={brush} photo={{ key: photo.url, blob: async () => photo.blob }} onChange={setMask} onDraw={() => setShowMask(true)} /> : tool === 'Crop' ? <CropLayer geo={geo} ratio={pr} turning={turning} size={full} onChange={frameIt} />
    : tool === 'Remove' && !peek ? <RemoveLayer size={wipe} busy={erasing} onStroke={(points) => { setSpotId(''); setSpots((l) => [...l, { id: crypto.randomUUID(), on: true, size: wipe, points, thumb: '', patch: {} }]) }} /> : undefined
  const atStart = recipe ? same({ ...cfg, masks: [] }, recipeConfig(recipe, photo.film, grain)) : !!proposal && same({ ...cfg, masks: [] }, proposal.config)
  // What the details beside the photo are about follows the tool in use.
  const about = tool === 'Masks' ? 'masks' : tool === 'Looks' && own ? 'mine' : tool === 'Looks' && recipe ? 'recipe' : tool === 'References' ? 'reference' : 'adjust'
  const more = { masks: 'Mask tools', recipe: 'Film details', mine: 'Look details', reference: 'Reference details', adjust: 'All controls' }[about]
  const tune = () => { showTool('Light'); setSide('detail') }
  const refWait = !!busy[`dir-${refId}`], refError = errors[`dir-${refId}`] ?? ''
  return (
    <div className="h-full" {...dropProps}>
      {file}
      <div className="edit" data-side={!!side && !focus} data-focus={focus} inert={!!opening || home || !!fly}>
        <Head spaces={spaces} left={<>
          <button aria-label="Start screen" title="Start screen" className="icon-btn" onClick={() => setHome(true)}><Logo /></button>
          <IconButton icon="undo" label="Undo" keys="Ctrl Z" disabled={!history.canUndo} onClick={undo} />
          <IconButton icon="redo" label="Redo" keys="Ctrl Shift Z" className="wide" disabled={!history.canRedo} onClick={redo} />
          <p className="name" title={photo.name}>{photo.name}</p><p className="wide savedtxt" role="status">{saved === undefined ? '' : saved ? 'Saved' : 'Saving…'}</p></>}>
          <IconButton icon="split" label="Before and after" keys="1" className="wide" aria-pressed={view === 'compare'} onClick={() => setView(view === 'compare' ? 'edited' : 'compare')} />
          <IconButton icon="side" label="Side by side" keys="4" className="wide" aria-pressed={view === 'side'} onClick={() => setView(view === 'side' ? 'edited' : 'side')} />
          <button className="icon-btn" aria-label="Hold to see the original" title="Hold to see the original (B)" aria-pressed={peek} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setPeek(true) }} onPointerUp={() => setPeek(false)} onPointerCancel={() => setPeek(false)} onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') setPeek(true) }} onKeyUp={() => setPeek(false)} onBlur={() => setPeek(false)}><Icon name="eye" /></button>
          <IconButton icon="scope" label="Scopes" className="wide" aria-pressed={scope} onClick={() => setScope(!scope)} />
          <IconButton icon="focus" label="Only the photo" keys="F" className="wide" onClick={() => enterFocus(true)} />
          {keysButton}
          <div data-export className="ml-1.5"><button className="btn-main" aria-expanded={exporting} onClick={() => setExporting(!exporting)}>Export</button>
            {exporting && <ExportBar photo={{ ...photo, ...(([width, height]) => ({ width, height }))(outSize(photo.width, photo.height, bent)) }} geo={bent} config={cfg} label={proposal ? label(proposal) : recipe?.name ?? own?.name ?? ''} untouched={untouched} shots={shots} marked={marked} current={() => { store(); return roll.current }} onPart={setExported} />}</div>
        </Head>
        <Roll exported={exporting ? exported : []} shots={shots} open={photo.id} opening={opening} live={cfg === blank ? undefined : refilm({ [active]: cfg }, photo.film, shots.find((x) => x.id === photo.id)?.film ?? null)[active]} marked={marked} adding={adding} applied={applied.length} liveGeo={bent} canApply={!untouched} saved={saved} onOpen={openShot} onMark={setMarked} onRemove={removeShots} onAdd={() => input.current?.click()} onApply={applyToOthers} onUndo={undoApply} />
        <main className="stage">
          <Stage photo={framed!} look={active} reference={reference} referenceSrc={reference?.url ?? ''} view={peek && view !== 'side' ? 'original' : view} original={original} edited={edited} layer={layer} zoom={zoom} onZoom={setZoom} hand={hand} toast={toast} />
          <div className="alerts">
            <div className="empty:hidden"><RawSwitch raw={raw} /></div>
            {errors.upload && <div className="flex items-start gap-2"><Notice bad>{errors.upload}</Notice><button className="text-dim hover:text-ink" aria-label="Close message" onClick={() => setErrors((e) => ({ ...e, upload: '' }))}>✕</button></div>}
            {renderError && <div><Notice bad>{renderError}</Notice></div>}
            {tool === 'References' && !side && refError && <div><Notice bad onRetry={() => reference && create([reference])}>{refError}</Notice></div>}
          </div>
          {scope && <div className="scopes"><Scope now={pixels} was={before} /></div>}
          {whole && <div className="zoomer croptools"><CropTools geo={geo} onChange={frameIt} /></div>}
          {narrow() && !focus && !whole && tool !== 'Remove' && <div className="zoomer"><IconButton icon="split" label="Before and after" aria-pressed={view === 'compare'} onClick={() => setView(view === 'compare' ? 'edited' : 'compare')} /><IconButton icon="scope" label="Scopes" aria-pressed={scope} onClick={() => setScope(!scope)} /></div>}
          {(zoom.z > 1 || focus) && !narrow() && <div className="zoomer">
            {layer && zoom.z > 1 && <IconButton icon="hand" label="Hand: move the photo" keys="H" aria-pressed={hand} onClick={() => setHand(!hand)} />}
            <IconButton icon="minus" label="Zoom out" keys="−" disabled={zoom.z === 1} onClick={() => zoomBy(1 / 1.4)} />
            <button className="num w-12 text-center font-medium" title="Fit the photo (0). Zoom shows a 1600 pixel preview; the export uses the full photo." aria-label={zoom.z === 1 ? 'Photo fits the viewer' : 'Fit the photo'} onClick={() => setZoom(FIT)}>{zoom.z === 1 ? 'Fit' : `${zoom.z.toFixed(1)}×`}</button>
            <IconButton icon="plus" label="Zoom in" keys="+" disabled={zoom.z >= 8} onClick={() => zoomBy(1.4)} />
            {focus && <IconButton icon="exit" label="Back to the tools" keys="F" onClick={() => enterFocus(false)} />}</div>}
        </main>
        <section className="dock" aria-label="Tools">
          <div className={`panel ${tool === 'Crop' ? 'taller crophigh' : tool === 'Lens' ? 'tall lenshigh' : tool === 'Masks' ? (mask ? 'taller' : 'tall') : tool === 'Colour' ? 'tall' : tool === 'Harmony' || (tool === 'Finish' && glowing) ? 'taller' : ''}`} role="tabpanel" aria-label={tool}>
            {tool === 'Looks' && <Strip photo={photo} looks={looks} active={active} onPick={(l) => pick(l, true)} onAll={() => setMain('recipes')} onKeep={untouched || (own && same({ ...cfg, masks: [] }, { ...own.config, masks: [] })) ? undefined : () => setKeeping(true)} />}
            {tool === 'Crop' && <CropBar geo={geo} ratio={pr} knob={turnBy} onKnob={setTurnBy} onChange={frameIt} />}
            {tool === 'Remove' && <RemoveBar spots={spots} size={wipe} chosen={spotId} onSize={setWipe} onChoose={setSpotId} onChange={setSpots} />}
            {tool === 'Lens' && <LensBar lens={geo.lens} guess={guess} camera={photo.shot.camera} jpegOfRaw={photo.raf && !rawOn} onGuess={() => useLens(guess)} knob={lensKnob} onKnob={setLensKnob} onChange={(lens) => setGeo({ ...geo, lens })} onChoose={() => setChoosing(true)} />}
            {tool === 'References' && <RefStrip refs={refs} directions={directions} active={active} working={refs.filter((r) => busy[`dir-${r.id}`]).map((r) => r.id)} onPick={pickRef} onFind={() => setMain('references')} />}
            {(tool === 'Light' || tool === 'Colour' || tool === 'Finish') && <Tune tool={tool} glowing={glowing} onGlow={setGlowing} config={cfg} onChange={change} />}
            {tool === 'Harmony' && <HarmonyBar config={cfg} was={before} onChange={change} />}
            {tool === 'Curve' && <CurveBar config={cfg} bins={before?.bins} onChange={change} />}
            {tool === 'Masks' && <MaskBar masks={cfg.masks} selected={mask?.id ?? null} brush={brush} onBrush={(b) => { setBrush(b); setView('edited'); setShowMask(true) }} onDelete={(id) => { change({ ...cfg, masks: cfg.masks.filter((x) => x.id !== id) }); setMaskId(null); setBrush((b) => ({ ...b, on: false, erase: false, edit: false, take: false })) }} onSelect={(id) => { setMaskId(id); setBrush((b) => ({ ...b, on: false, erase: false, edit: false, take: false })) }} onTurn={() => showMask && setShowMask(false)} onChange={(masks) => change(glowFromMask(cfg, masks))}
              onAdd={(m) => { change({ ...cfg, masks: [...cfg.masks, m] }); setMaskId(m.id); setShowMask(true); setView('edited'); setBrush((b) => ({ ...b, on: false, erase: false, edit: false, take: false })); if (!narrow()) setSide('detail') }} />}
          </div>
          <Tabs label="Tools" tabs={TOOLS.map((t) => [t, t])} now={tool} onGo={showTool}
            start={!ai ? <span /> : <button aria-expanded={side === 'analysis'} onClick={() => setSide(side === 'analysis' ? '' : 'analysis')}>AI analysis</button>}
            end={<button aria-expanded={side === 'detail'} onClick={() => setSide(side === 'detail' ? '' : 'detail')}>{more}</button>} />
        </section>
        <Side label="Details" on={!!side} onClose={() => setSide('')}>
          {side === 'analysis' ? <AnalysisPanel photo={photo} film={photo.film && filmName(photo.film)} analysis={analysis} busy={!!busy.analysis} error={errors.analysis ?? ''} onRun={() => analyse(photo)} onSearch={() => setMain('references')} />
            : about === 'mine' ? <section><h3 className="mb-1 text-[26px] leading-tight font-medium">{own!.name}</h3><p className="mb-4 text-dim">Your own look. It works on any photo.</p><button className="btn-main" onClick={() => { setSide(''); setExporting(true) }}>Export for DaVinci</button>
              <div className="mt-4 flex gap-2"><button className="btn" onClick={tune}>Adjust</button><button className="btn" onClick={() => { setMine((m) => m.filter((x) => x.id !== own!.id)); setSide(''); open(NONE) }}>Delete look</button></div></section>
            : about === 'recipe' ? <RecipePanel recipe={recipe!} shotOn={photo.film} grain={grain} onGrain={setGrain} onAdjust={tune} />
            : about === 'reference' ? <ReferencePanel reference={reference} direction={directions.find((d) => d.reference_id === refId) ?? null} own={photo.measured.palette} busy={refWait} error={refError} onRun={() => reference && create([reference])} onAdjust={() => { if (refId) open(refId); tune() }} />
            : about === 'masks' ? <>
              {mask && view !== 'edited' && <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><span className="text-dim">Masks are drawn on the edited photo.</span><button className="btn" onClick={() => setView('edited')}>Show mask tools</button></div>}
              <MaskPanel masks={cfg.masks} selected={mask?.id ?? null} show={showMask} brush={brush} onShow={setShowMask} onBrush={setBrush} onSelect={setMaskId} onChange={(masks) => change(glowFromMask(cfg, masks))} /></>
            : <Adjust glow={{ photo: photo.url, bare, onBare: setBare, comparing: view === 'compare', onCompare: () => setView(view === 'compare' ? 'edited' : 'compare'), onMasks: () => showTool('Masks') }} config={config} bins={before?.bins} onChange={change} clear={untouched} onClear={() => change(neutral())} proposalName={recipe ? 'recipe' : 'AI edit'} onProposal={recipe ? () => change({ ...recipeConfig(recipe, photo.film, grain), masks: cfg.masks }) : proposal && (() => change({ ...proposal.config, masks: cfg.masks }))} atProposal={atStart} />}
        </Side>
        {main === 'recipes' && <Recipes key={photo.id} photo={photo.url} film={photo.film} active={active} onPick={applyRecipe} onShow={() => setMain('photo')} />}
        {main === 'references' && <References keep={keepPicking} onShow={(id) => { open(id); setTool('References') }} refs={refs} done={directions.map((d) => d.reference_id)} queries={analysis?.search_queries ?? []} thinking={!!busy.analysis} error={errors.refs ?? ''} working={creating} selected={refId} onClose={() => setMain('photo')}
          onAdd={addRefs} onOpen={(id) => { setRefId(id); if (directions.some((d) => d.reference_id === id)) setActive(id); else if (recipe) setActive(NONE); showTool('References'); setSide('detail') }} onRemove={dropRef} onCreate={() => create(refs.filter((r) => !directions.some((d) => d.reference_id === r.id)))} />}
      </div>
      {keeping && <SaveSheet src={edited} start={recipe ? `My ${recipe.name}` : ''} onSave={keepLook} onClose={() => setKeeping(false)} />}
      {choosing && <LensSheet now={geo.lens.name} camera={photo.shot.camera} onClose={() => setChoosing(false)} onPick={useLens} />}
      {video}{clips}{motion}{start}{dropping}{dialog}<PencilLayer key="pencil" />
    </div>
  )
}

const when = (t: number) => { const d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5), h = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return days === 0 ? `today at ${h}` : days === 1 ? `yesterday at ${h}` : `on ${d.toLocaleDateString([], { day: 'numeric', month: 'long' })}` }
/** The first screen, in daylight. When the first photo opens, the first drawing becomes that photo and the blue rolls up. */
function Start({ kept, over, adding, error, spaces, back, fly, onGone, onOpen }: { kept?: { pics: Blob[]; count: number; at: number; onResume: () => void; onFresh: () => void }; over: boolean; adding: { done: number; of: number } | null; error?: string; spaces: ReactNode; back?: () => void; fly: string; onGone: () => void; onOpen: () => void }) {
  const root = useRef<HTMLElement>(null), pics = useMemo(() => (kept?.pics ?? []).map((b) => URL.createObjectURL(b)), [kept?.at])
  useEffect(() => {
    if (!fly) return
    const from = root.current!.querySelector('.steps svg')!.getBoundingClientRect(), to = document.querySelector('#stage [data-box]')?.getBoundingClientRect()
    if (calm() || !to?.width) return onGone()
    const f = new Image(); let gone = false
    f.className = 'fly'; f.src = fly
    const box = (r: DOMRect) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` }), how = { duration: 760, easing: 'cubic-bezier(.65,0,.15,1)', fill: 'both' as const }
    f.decode().catch(() => {}).then(async () => {
      if (gone) return
      document.body.append(f)
      root.current?.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], how)
      await f.animate([box(from), box(to)], how).finished.catch(() => {})
      f.remove(); if (!gone) onGone()
    })
    return () => { gone = true; f.remove() }
  }, [fly])
  const busy = !!adding && !back
  return (
    <main ref={root} className={`blue ${over ? 'over' : ''}`}>
      {spaces}
      <div className="hero">
        <h1 className="word" data-t="Afterframe">Afterframe</h1>
        <h2>{over ? 'Let go to open' : busy ? 'Opening your photos' : kept ? 'Pick up where you left off' : 'Drop your photos'}</h2>
        <div className="act">
          {kept && !busy ? <><ul className="keptpics">{pics.map((p) => <li key={p}><img src={p} alt="" /></li>)}</ul><p>{kept.count === 1 ? '1 photo with its edits' : `${kept.count} photos with their edits`}, saved in this browser {when(kept.at)}.</p><div className="go"><button className="btn-main !px-6 !py-3" onClick={kept.onResume}>Continue</button><button className="quiet" onClick={kept.onFresh}>Start fresh</button></div></> : <>
          <p>One or many. JPG, PNG, HEIC, and RAW from Fujifilm, Canon, Nikon, Sony and more. {PUBLIC && plain ? 'No account needed. Your photos and videos stay in this browser.' : PUBLIC ? 'No account needed. Your photos stay in this browser; only if you are signed in to Claude and use an AI tool does a smaller copy go to Claude.' : 'They stay in this browser; a smaller copy of each photo you open goes to Claude for the analysis.'}</p>
          <div className="go">{busy ? <span className="busy-bar w-60" role="status" aria-label="Opening your photos" /> : <><button className="btn-main !px-6 !py-3" onClick={onOpen}>Choose photos</button>{back && <button className="quiet" onClick={back}>Back to your photos</button>}</>}</div></>}
          {error && <Notice bad>{error}</Notice>}
          <p className="num mt-2 text-sm">Version {VERSION}</p>
        </div>
      </div>
      <Steps steps={EDIT_STEPS} still={!!fly} />
    </main>
  )
}

const slug = (t: string) => t.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
function ExportBar({ geo, photo, config, label, untouched, shots, marked, current, onPart }: { geo: Geo; photo: Photo; config: Config; label: string; untouched: boolean; shots: Shot[]; marked: string[]; current: () => Shot[]; onPart: (ids: string[]) => void }) {
  const [format, setFormat] = useState<'jpg' | 'png' | 'cube'>('jpg')
  const [quality, setQuality] = useState(95)
  const [many, setMany] = useState(marked.length > 1)
  const [state, setState] = useState<{ busy?: string; error?: string; done?: string; part?: number }>({}), stop = useRef(false)
  useEffect(() => () => { stop.current = true; onPart([]) }, [])
  // A new choice is a new export: the button offers it again.
  useEffect(() => setState((s) => (s.done ? {} : s)), [format, many, quality])
  const count = marked.length || shots.length
  async function go() {
    stop.current = false
    onPart([])
    setState({ busy: 'Exporting, a few seconds…' })
    try {
      if (format === 'cube') {
        const name = label || 'My edit', text = await run<string>('cube', { config, name }), how = await saveCube(`${slug(name).toLowerCase() || 'afterframe'}.cube`, text)
        return setState({ done: how === 'zip' ? 'Saved. Unzip it, then add the .cube in DaVinci under Project settings, Colour management.' : 'Saved. Add it in DaVinci under Project settings, Colour management.' })
      }
      const type = format === 'jpg' ? 'image/jpeg' : 'image/png', packed = await canSave()
      const base = (n: string) => slug(n.replace(/\.[^.]+$/, '')) || 'photo'
      if (many && shots.length > 1) {
        const list = current().filter((x) => !marked.length || marked.includes(x.id)), files: { name: string; data: Blob }[] = [], failed: string[] = [], jpeg: string[] = [], used = new Set<string>(), ready: string[] = []
        for (const [i, x] of list.entries()) {
          if (stop.current) return
          setState({ busy: `Exporting ${i + 1} of ${list.length}…`, part: i / list.length })
          try {
            const { data, camera } = await finishShot(x, type, quality / 100), look = x.work.active.startsWith('r:') ? slug(x.work.active.slice(2)).toLowerCase() : x.work.edits[x.work.active] || x.work.spots.some((v) => v.on) || changes(x.work.geo, 'crop') ? 'edited' : 'original'
            let name = `${base(x.name)}_${look}`
            for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base(x.name)}-${n}_${look}`
            if (camera) jpeg.push(x.name)
            used.add(name.toLowerCase()); files.push({ name: `${name}.${format}`, data }); ready.push(x.id); onPart([...ready])
          } catch { failed.push(x.name) }
        }
        if (stop.current) return
        if (!files.length) throw new Error('None of these photos could be exported. Try again with fewer photos.')
        setState({ busy: packed ? 'Putting them in one ZIP…' : 'Almost there…', part: 1 })
        await save(packed ? [{ name: `photos_${files.length}.zip`, data: await zip(files) }] : files)
        const lost = [failed.length ? `These could not be exported: ${failed.join(', ')}.` : '', jpeg.length ? `The RAW could not be developed for ${jpeg.join(', ')}, so the camera JPEG was used.` : ''].filter(Boolean).join(' ')
        return setState(lost ? { error: `Exported ${files.length} photos. ${lost}` } : { done: packed ? `Saved ${files.length} photos in photos_${files.length}.zip.` : '', part: packed ? 1 : undefined })
      }
      const blob = await run<Blob>('export', { config, type, quality: quality / 100, geo })
      const filename = `${base(photo.name)}_${slug(label).toLowerCase().slice(0, 40) || 'edited'}.${format}`
      const how = await save([{ name: filename, data: format === 'jpg' ? withExif(blob, sizeInExif(photo.segment, photo.width, photo.height)) : blob }])
      setState({ done: how === 'saved' ? `Saved ${filename}.` : '' })
    } catch (e) {
      const code = (e as { code?: string }).code
      setState(code === 'declined' ? {} : { error: code ? 'The file could not be saved. Try again, or open this page in a browser.' : (e as Error).message })
    }
  }
  return (
    <div className="pop rise" role="group" aria-label="Export options">
      {shots.length > 1 && format !== 'cube' && <fieldset disabled={!!state.busy} className="mb-4 space-y-1.5"><legend className="sr-only">Which photos</legend>
        <label className="flex items-center gap-1.5"><input type="radio" name="which" className="accent-powder" checked={!many} onChange={() => setMany(false)} />This photo</label>
        <label className="flex items-center gap-1.5"><input type="radio" name="which" className="accent-powder" checked={many} onChange={() => setMany(true)} />{marked.length ? `${count} selected${loose ? '' : ', in a ZIP'}` : `All ${count} photos${loose ? '' : ', in a ZIP'}`}</label></fieldset>}
      <fieldset className="flex items-center gap-3.5"><legend className="sr-only">Format</legend>{(['jpg', 'png', 'cube'] as const).map((f) => <label key={f} className="flex items-center gap-1.5"><input type="radio" name="format" className="accent-powder" checked={format === f} onChange={() => setFormat(f)} />{f === 'cube' ? 'LUT' : f.toUpperCase()}</label>)}{format !== 'cube' && !(many && shots.length > 1) && <span className="num narrow ml-auto whitespace-nowrap text-dim">{photo.width} × {photo.height}</span>}</fieldset>
      {format === 'cube' && <p className="mt-3 text-dim">A .cube file with the colours of this look, for DaVinci Resolve and other video editors. Glow, grain, masks and crop can't go in a LUT.</p>}
      {format === 'jpg' && <label className="mt-3 flex items-center gap-3">Quality<input type="range" className="range" min={60} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} /><span className="num w-7 text-right">{quality}</span></label>}
      <button className="btn-main mt-4 w-full" disabled={!!state.busy} onClick={go}>{state.busy ?? (state.part === 1 && state.done ? '✓ Exported' : `Export ${format === 'cube' ? '.cube' : format.toUpperCase()}`)}</button>
      {state.part !== undefined ? <div className="part-bar mt-3" aria-hidden><i style={{ transform: `scaleX(${state.part})` }} /></div> : state.busy && <div className="busy-bar mt-3" />}
      {(state.done || state.error || (untouched && !many && format !== 'cube')) && <p role="status" className={`mt-3 ${state.error ? 'text-pop' : 'text-dim'}`}>{state.error || state.done || 'No edits yet: this exports a copy that looks like the original.'}</p>}
    </div>
  )
}
