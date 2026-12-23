import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type PointerEvent as PE, type ReactNode } from 'react'
import { Slider } from '../Adjust'
import { REEL_STEPS, Steps } from '../art'
import { Head, IconButton, Segments, Side, Tabs } from '../chrome'
import { narrow, nudge } from '../pencil'
import type { Shot as RollShot } from '../Roll'
import { downloadsReady } from '../claude'
import { RECIPES, SIMS } from '../recipeData'
import { Busy, Notice, Section } from '../ui'
import { direct, follow, layWords, review, toBeats, TOPICS, UNSEEN, type Plan, type Scene, type Tips, type Topic } from './director'
import { draw, loadFonts } from './draw'
import { dress, openMedia, REFERENCE, release } from './media'
import { recorder, record, type Recorder } from './recorder'
import { findEnds, openReference, pattern, readReference, type RefVideo } from './reference'
import { ANIMS, empty, ENTERS, FITS, grid, LIMIT, MOTIONS, newShot, newWords, PLACES, quickCut, starts, STYLES, total, type Media, type Music, type Reel, type Shot, type Words } from './model'
import { KITS, makeTrack, playInto, readMusic, respace } from './music'
import { bake, hasPlants, open3d, plants, START, type Incoming, type Job } from '../motion/session'
import { makeVideo } from './render'
import Timeline, { type Sel } from './Timeline'

const W = 720, H = 1280
type Tab = 'create' | 'shot' | 'text' | 'music' | 'look'
const clock = (s: number) => `${Math.floor(s / 60)}:${(Math.floor(s * 10) / 10 % 60).toFixed(1).padStart(4, '0')}`
const Pick = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) => (
  <label className="grid grid-cols-[6.2rem_1fr] items-center gap-2"><span className="text-dim">{label}</span><select className="field" value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
)
const Files = ({ children, accept, multiple, onFiles, className = 'btn', label }: { children: ReactNode; accept: string; multiple?: boolean; onFiles: (f: File[]) => void; className?: string; label: string }) => {
  const ref = useRef<HTMLInputElement>(null)
  return <><input ref={ref} type="file" className="hidden" aria-label={label} {...{ accept, multiple }} onChange={(e: ChangeEvent<HTMLInputElement>) => { onFiles([...(e.target.files ?? [])]); e.target.value = '' }} /><button className={className} onClick={() => ref.current?.click()}>{children}</button></>
}
function Copy({ text, children }: { text: string; children: ReactNode }) {
  const [said, say] = useState('')
  return <button className="link" onClick={() => navigator.clipboard.writeText(text).then(() => say('Copied'), () => say('Select the text and press Ctrl+C')).then(() => setTimeout(() => say(''), 2500))}>{said || children}</button>
}

type Notes = Record<Topic, string>
const readNotes = (): Notes => { try { const n = JSON.parse(localStorage.getItem('reel-notes') ?? '{}'); return { technique: String(n.technique ?? ''), idea: String(n.idea ?? ''), tip: String(n.tip ?? '') } } catch { return { technique: '', idea: '', tip: '' } } }
const HINTS: Record<Topic, [string, string]> = {
  technique: ['How it should be made', 'Seconds per photo, order, rhythm, transitions, text, music, film recipe. For example: 1 second per photo, start with the temple, whip pans, no text.'],
  idea: ['What it should feel like', 'The story or the mood, in your own words. For example: calm, like walking alone at night after the rain.'],
  tip: ['What do you want feedback on?', 'Optional. Leave it empty and Claude says what it would change in the reel you have now.'] }

export default function VideoEditor({ spaces, keysButton, shots, fileOf, shown, grain, openPhoto, incoming, onAnimate }: { spaces: ReactNode; keysButton: ReactNode; shots: RollShot[]; fileOf: (id: string) => Promise<File>; shown: boolean; grain: number; openPhoto: (() => Promise<File>) | null; incoming: Incoming | null; onAnimate: (j: Job) => void }) {
  const [reel, setReel] = useState<Reel>(empty), [media, setMedia] = useState<Media[]>([]), [music, setMusic] = useState<Music | null>(null)
  const [sel, setSel] = useState<Sel>(null), [tab, setTab] = useState<Tab>('create'), [side, setSide] = useState(() => !narrow()), [playing, setPlaying] = useState(false), [guides, setGuides] = useState(false)
  const [topic, setTopic] = useState<Topic>('technique'), [notes, setNotes] = useState(readNotes), [seconds, setSeconds] = useState('0')
  const [ref, setRef] = useState<RefVideo | null>(null), [useSound, setUseSound] = useState(true), [useColours, setUseColours] = useState(true), [tips, setTips] = useState<Tips | null>(null)
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [plan, setPlan] = useState<Plan | null>(null), [over, setOver] = useState(false), [exporting, setExporting] = useState(false)
  const byId = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]), g = useMemo(() => grid(reel, music), [reel.start, reel.bpm, music]), at = starts(reel), dur = g.time(total(reel))
  const live = useRef({ reel, g, byId, music, dur, media }); live.current = { reel, g, byId, music, dur, media }

  // ---------- undo ----------
  type Was = { reel: Reel; music: Music | null }
  const past = useRef<Was[]>([]), next = useRef<Was[]>([]), last = useRef({ key: '', at: 0 })
  const edit = useCallback((f: (r: Reel) => Reel, key = '') => {
    const r = live.current.reel, n = f(r)
    if (n === r) return
    if (!key || key !== last.current.key || Date.now() - last.current.at > 900) { past.current.push({ reel: r, music: live.current.music }); if (past.current.length > 100) past.current.shift() }
    last.current = { key, at: Date.now() }; next.current = []
    live.current.reel = n
    setReel(n)
  }, [])
  const step = (from: Was[], to: Was[]) => { const was = from.pop(); if (!was) return; const r = was.reel; to.push({ reel: live.current.reel, music: live.current.music }); live.current.music = was.music; setMusic(was.music); last.current.key = ''; const have = live.current.byId, clean = { ...r, shots: r.shots.filter((s) => have.has(s.media)) }; if (clean.look !== live.current.reel.look) relook(clean.look); setReel(clean) }
  const undo = () => step(past.current, next.current), redo = () => step(next.current, past.current)

  // ---------- playing ----------
  const canvas = useRef<HTMLCanvasElement>(null), head = useRef<HTMLElement | null>(null), stampEl = useRef<HTMLSpanElement>(null), time = useRef(0), audio = useRef<AudioContext | null>(null), track = useRef<ReturnType<typeof playInto> | null>(null), began = useRef<() => number>(() => 0)
  const paint = useCallback(() => {
    const c = canvas.current?.getContext('2d', { alpha: false }), { reel, g, byId } = live.current, t = time.current
    if (!c) return
    draw(c, W, H, reel, g, t, (s) => { const m = byId.get(s.media); return !m ? null : m.bitmap ? { image: m.bitmap, width: m.bitmap.width, height: m.bitmap.height } : m.video && m.video.readyState > 1 ? { image: m.video, width: m.width, height: m.height } : null }, (s) => byId.get(s.media)?.kind === 'clip')
    if (head.current) head.current.style.transform = `translateX(${g.beat(t) * Number(head.current.dataset.px)}px)`
    if (stampEl.current) stampEl.current.textContent = clock(t)
  }, [])
  /** Keeps the right clip at the right moment. The next one is wound to its start before it is needed. */
  const wind = useCallback((run: boolean) => {
    const { reel, g, byId } = live.current, at = starts(reel), b = g.beat(time.current + 1e-4), used = new Set<HTMLVideoElement>()
    reel.shots.forEach((s, i) => {
      const v = byId.get(s.media)?.video
      if (!v || used.has(v)) return
      const now = b >= at[i] && b < at[i + 1]
      if (now) {
        used.add(v)
        const want = Math.min((v.duration || 1) - 0.04, s.from + time.current - g.time(at[i]))
        if (run && want < (v.duration || 1) - 0.1) { if (Math.abs(v.currentTime - want) > 0.18 && !v.seeking) v.currentTime = want; if (v.paused) v.play().catch(() => {}) } else { v.pause(); if (Math.abs(v.currentTime - want) > 0.02) v.currentTime = want }
      } else if (run && at[i] > b && at[i] - b < 3 && !byId.get(reel.shots.find((_, k) => b >= at[k] && b < at[k + 1])?.media ?? '')?.video?.isSameNode(v)) { used.add(v); v.pause(); if (Math.abs(v.currentTime - s.from) > 0.05 && !v.seeking) v.currentTime = s.from }
    })
    byId.forEach((m) => { if (m.video && !used.has(m.video)) m.video.pause() })
  }, [])
  const silence = () => { track.current?.stop(); track.current = null }
  const sound = useCallback(() => {
    silence()
    const { music, g, reel, dur } = live.current, t = time.current
    if (!music) { const p = performance.now(); began.current = () => t + (performance.now() - p) / 1000; return }
    const a = (audio.current ??= new AudioContext()), when = a.currentTime + 0.05
    a.resume()
    track.current = playInto(a, music, g, reel.volume, dur, t, when)
    began.current = () => t + Math.max(0, a.currentTime - when - (a.outputLatency || 0))
  }, [])
  const stop = useCallback(() => { silence(); setPlaying(false) }, [])
  const toggle = () => { if (playing) return stop(); if (!total(reel)) return; if (time.current >= dur - 0.05) time.current = 0; sound(); setPlaying(true) }
  const seek = useCallback((t: number) => { time.current = Math.max(0, Math.min(live.current.dur, t)); if (track.current || playingRef.current) sound(); wind(playingRef.current); paint() }, [])
  const playingRef = useRef(false); playingRef.current = playing
  useEffect(() => {
    if (!playing) { wind(false); paint(); return }
    let id = 0
    const go = () => { time.current = began.current(); if (time.current >= live.current.dur) { time.current = live.current.dur - 0.001; paint(); return stop() } wind(true); paint(); id = requestAnimationFrame(go) }
    id = requestAnimationFrame(go)
    return () => cancelAnimationFrame(id)
  }, [playing])
  useEffect(() => { if (playing) sound() }, [g, dur, music, reel.volume])
  useEffect(() => { if (time.current > dur) time.current = Math.max(0, dur - 0.001); if (!playing) { wind(false); paint() } })
  useEffect(() => { loadFonts().then(paint, () => {}) }, [])
  useEffect(() => { if (!shown) stop() }, [shown])
  useEffect(() => {
    const vs = media.flatMap((m) => m.video ?? []), on = () => { if (!playingRef.current) paint() }
    vs.forEach((v) => v.addEventListener('seeked', on))
    return () => vs.forEach((v) => v.removeEventListener('seeked', on))
  }, [media])

  // ---------- files ----------
  const work = async (text: string, f: () => Promise<void>) => { setBusy(text); setError(''); try { await f() } catch (e) { setError((e as Error).message) } finally { setBusy('') } }
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const add = (files: File[], o: { graded?: boolean; ai?: boolean; before?: string } = {}) => {
    const sounds = files.filter((f) => f.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg|flac)$/i.test(f.name)), rest = files.filter((f) => !sounds.includes(f))
    if (sounds[0]) loadMusic(sounds[0])
    if (rest.length) queue.current = queue.current.then(() => work('Opening your files…', async () => {
      const bad: string[] = []
      for (const [i, f] of rest.entries()) {
        if (live.current.media.filter((m) => !m.still).length >= LIMIT) { bad.push(`A reel holds up to ${LIMIT} files. The rest were left out.`); break }
        setBusy(`Opening ${i + 1} of ${rest.length}…`)
        try {
          let m = await openMedia(f, o.graded)
          if (o.ai) m.ai = true
          const look = live.current.reel.look
          if (look) { const d = await dress(m, look, grain, colours.current); if (d !== m) { m.bitmap?.close(); URL.revokeObjectURL(m.thumb); m = d } }
          live.current.media = [...live.current.media, m]; live.current.byId.set(m.id, m)
          setMedia(live.current.media)
          edit((r) => { const s = newShot(m, m.kind === 'clip' ? { beats: Math.max(1, Math.min(o.before ? 12 : 8, Math.floor(live.current.g.beat(m.duration)))) } : { motion: (['in', 'left', 'out', 'right'] as const)[r.shots.length % 4] }), k = o.before ? r.shots.findIndex((x) => x.id === o.before) : -1; return { ...r, shots: k < 0 ? [...r.shots, s] : [...r.shots.slice(0, k), s, ...r.shots.slice(k)], words: k < 0 ? r.words : r.words.map((w) => w.at > starts(r)[k] || (w.at === starts(r)[k] && k > 0) ? { ...w, at: w.at + s.beats } : w) } }, 'add')
        } catch (e) { bad.push(`${f.name}: ${(e as Error).message}`) }
      }
      if (bad.length) throw new Error(bad.slice(0, 3).join(' '))
    }))
  }
  const loadMusic = (f: File) => work('Finding the beat…', async () => useTrack(await readMusic(f)))
  const useTrack = (m: Music) => { edit((r) => ({ ...r, start: m.best, bpm: Math.round(m.bpm) })); setTrack(m) }
  const relook = (look: string) => { queue.current = queue.current.then(() => work('Applying the look…', async () => {
    for (const [i, m] of live.current.media.entries()) {
      if (m.kind !== 'photo' || m.graded) continue
      setBusy(`Applying the look, ${i + 1} of ${live.current.media.length}…`)
      const d = await dress(m, look, grain, colours.current)
      live.current.media = live.current.media.map((x) => (x.id === d.id ? d : x))
      setMedia(live.current.media)
      const old = m.bitmap; setTimeout(() => { old?.close(); URL.revokeObjectURL(m.thumb) }, 1500)
    }
  })) }
  const remove = (id: string) => { const m = byId.get(id); if (!m) return; edit((r) => ({ ...r, shots: r.shots.filter((s) => s.media !== id) })); live.current.media = media.filter((x) => x.id !== id); setMedia(live.current.media); setSel(null); setTimeout(() => release(m), 500) }

  const colours = useRef<Blob | null>(null)
  /** Every photo open in Photo, with its edit, and then the cut. */
  const fromRoll = async (then: () => Promise<void>) => {
    const files: File[] = []; let ok = false
    await work('Getting your photos…', async () => { for (const [i, x] of shots.entries()) { setBusy(`Getting photo ${i + 1} of ${shots.length}, with its edit…`); files.push(await fileOf(x.id)) } ok = true })
    if (!ok) return
    add(files, { graded: true }); await queue.current; await then()
  }

  // ---------- making the edit ----------
  const note = (t: Topic, v: string) => setNotes((n) => { const x = { ...n, [t]: v }; try { localStorage.setItem('reel-notes', JSON.stringify(x)) } catch { /* private window */ } return x })
  const setTrack = (m: Music) => { live.current.music = m; setMusic(m) }
  /** Seconds to beats on the track that will play, then everything goes in as one step that Undo takes back. */
  const arrange = (list: { shot: Shot; secs: number }[], track: Music, o: { fromStart?: boolean; from?: number | null; words?: (shots: Shot[], beat: number) => Words[]; look?: string; pulse?: boolean | null }) => {
    const near = o.from == null ? null : { ...track, best: track.beats.reduce((b, t, i) => (Math.abs(t - o.from!) < Math.abs(track.beats[b] - o.from!) ? i : b), 0) }
    const r = toBeats(list.map((x) => x.secs), near ?? track, !!o.fromStart), shots = list.map((x, i) => ({ ...x.shot, beats: r.beats[i] })), sum = r.beats.reduce((a, b) => a + b, 0)
    const words = o.words?.(shots, 60 / r.music.bpm) ?? live.current.reel.words.filter((w) => w.at + w.beats <= sum), look = o.look ?? live.current.reel.look, changed = look !== live.current.reel.look
    edit((x) => ({ ...x, shots, words, start: r.start, bpm: Math.round(r.music.bpm), look, pulse: o.pulse ?? x.pulse }))
    setTrack({ ...r.music, best: track.best * Math.round(r.music.bpm / track.bpm) })
    setSel(null); time.current = 0
    if (changed) relook(look)
  }
  const sounding = () => (ref?.music && useSound ? ref.music : null)
  const lookOf = () => (ref && useColours ? REFERENCE : undefined)
  const create = (feedback = '') => work('Claude is looking at your pictures…', async () => {
    const own = live.current.music && !live.current.music.built ? live.current.music : null, track = sounding() ?? own, secs = Number(seconds), copy = ref && { video: ref, shots: pattern(ref, secs || Math.min(ref.secs, 60)) }
    setBusy('Claude is planning the reel. This can take a minute…')
    const p = await direct(live.current.media.filter((m) => !m.still), { technique: notes.technique, idea: notes.idea, feedback }, secs, track, copy)
    let m = track
    if (!m) { setBusy('Making a track…'); const now = live.current.music; m = now?.name === p.track && now.built ? now : await makeTrack(KITS.find((k) => k.name === p.track)!) }
    if (ref && useColours) colours.current = ref.colours
    arrange(p.shots.map((shot, i) => ({ shot, secs: p.secs[i] })), m, { fromStart: !!sounding(), from: sounding() ? null : p.from, words: (s, b) => layWords(p.words, s, b), look: p.look ?? lookOf(), pulse: p.pulse })
    setPlan(p); setTips(null)
    if (p.animate || move3d) { await queue.current; await animate() }
  })
  const quick = () => work('Cutting…', async () => {
    const m = sounding() ?? live.current.music ?? await makeTrack(KITS[0]), files = live.current.media.filter((m) => !m.still), secs = Number(seconds)
    if (ref && useColours) colours.current = ref.colours
    if (ref) arrange(follow(pattern(ref, secs || Math.min(ref.secs, 60)), files.map((f) => newShot(f, { fit: ref.reading?.fit ?? 'fill' }))), m, { fromStart: !!sounding(), look: lookOf() })
    else { const s = quickCut(files, secs || Math.min(30, Math.max(8, files.length * 1.1)), m.bpm); arrange(s.map((shot) => ({ shot, secs: (shot.beats * 60) / m.bpm })), m, {}) }
    if (move3d) { await queue.current; await animate() }
  })
  const [cutting, setCutting] = useState<File | null>(null), [rec, setRec] = useState<Recorder>(null), [recording, setRecording] = useState(''), recStop = useRef<AbortController | null>(null)
  useEffect(() => { recorder().then(setRec); return () => recStop.current?.abort() }, [])
  const capture = async () => {
    if (rec?.kind !== 'record') return
    const c = (recStop.current = new AbortController()); setError(''); setRecording('Opening the recorder…')
    try { setCutting(await record(rec.api, setRecording, c.signal)) } catch (e) { if ((e as Error).name !== 'AbortError') setError((e as Error).message) } finally { setRecording('') }
  }
  const install = () => rec && rec.kind !== 'record' && rec.api.install[rec.kind === 'open' ? 'open' : 'request']!().then(() => recorder().then(setRec), () => setError('Claude could not install the app here. Use Install as app in the menu of this artifact.'))
  // ---------- photos that move ----------
  const [move3d, setMove3d] = useState(false), baking = useRef<AbortController | null>(null), [canStop, setCanStop] = useState(false)
  const isPhoto = (s: Shot) => live.current.byId.get(s.media)?.kind === 'photo'
  const swap = async (id: string, file: File) => {
    const s = live.current.reel.shots.find((x) => x.id === id), from = s && live.current.byId.get(s.media)
    if (!s || !from) return null
    const m = await openMedia(file)
    m.name = from.name; m.still = from.still ?? { media: from.id, motion: s.motion, x: s.x, y: s.y, zoom: s.zoom }
    live.current.media = [...live.current.media, m]; live.current.byId.set(m.id, m); setMedia(live.current.media)
    return m
  }
  const put = (made: Map<string, Media>, key = '') => edit((r) => ({ ...r, shots: r.shots.map((s) => { const m = made.get(s.id); return m ? { ...s, media: m.id, motion: 'still' as const, from: 0, x: 0.5, y: 0.5, zoom: 1 } : s }) }), key)
  /** Gives every photo shot of up to 3 seconds its own camera move, following the movement it already had. */
  const animate = async () => {
    const c = (baking.current = new AbortController()), made = new Map<string, Media>(), { reel, g } = live.current, at = starts(reel), secs = (i: number) => g.time(at[i + 1]) - g.time(at[i])
    const list = reel.shots.map((s, i) => ({ s, i })).filter(({ s, i }) => isPhoto(s) && secs(i) <= 3.05)
    if (!list.length) throw new Error(reel.shots.some(isPhoto) ? 'Only photo shots of up to 3 seconds can move. Make the shots shorter first.' : 'There are no photo shots to animate.')
    setCanStop(true)
    try {
      for (const [n, { s, i }] of list.entries()) {
        const m = live.current.byId.get(s.media)!, say = (t: string) => setBusy(`Making photo ${n + 1} of ${list.length} move. ${t}`)
        say('')
        const scene = await open3d(m.looked ?? m.file, say), mask = plants(scene)
        try {
          const move = ({ in: 'forward', out: 'back', left: 'left', right: 'right', up: 'forward', down: 'back', still: 'still' } as const)[s.motion], fill = s.fit === 'fill'
          const file = await bake(scene, { ...START, move, distance: 45, walk: 25, wind: hasPlants(mask) ? 35 : 0, secs: Math.min(3, Math.max(0.3, secs(i) + 0.05)), shape: fill ? 9 / 16 : 'original', centre: fill ? [s.x, s.y] : null, tight: fill ? s.zoom : 1, focus: scene.middle }, mask, () => {}, c.signal)
          const k = await swap(s.id, file); if (k) made.set(s.id, k)
        } finally { scene.photo.close() }
      }
    } catch (e) { if ((e as Error).name !== 'AbortError') throw e } finally { setCanStop(false); if (made.size) put(made) }
  }
  const back = () => { const o = file?.still; if (shot && o && byId.has(o.media)) setShot({ media: o.media, motion: o.motion, x: o.x, y: o.y, zoom: o.zoom, from: 0 }) }
  const inMotion = () => { const m = file?.still ? byId.get(file.still.media) : file; if (!shot || !m || m.kind !== 'photo') return; const o = file?.still ?? shot, len = g.time(at[index + 1]) - g.time(at[index]); stop(); onAnimate({ file: m.looked ?? m.file, name: m.name, shot: shot.id, shape: shot.fit === 'fill' ? 9 / 16 : 'original', centre: shot.fit === 'fill' ? [o.x, o.y] : null, tight: shot.fit === 'fill' ? o.zoom : 1, secs: Math.min(3, Math.max(1, Math.ceil(len * 2) / 2)) }) }
  useEffect(() => { if (incoming) work('Adding the clip…', async () => { const m = incoming.shot ? await swap(incoming.shot, incoming.file) : null; if (m && incoming.shot) put(new Map([[incoming.shot, m]])); else add([incoming.file]) }) }, [incoming])

  const study = (f: File, from: number, to: number) => work('Reading the reference video…', async () => {
    setCutting(null)
    const r = await openReference(f, (p) => setBusy(`Reading the reference video, ${Math.round(p * 100)}%…`), from, to)
    setRef((old) => { if (old) URL.revokeObjectURL(old.strip); return r })
    setBusy('Claude is looking at how it is edited…')
    try { const reading = await readReference(r); setRef((x) => (x?.strip === r.strip ? { ...x, reading } : x)) } catch (e) { setRef((x) => (x?.strip === r.strip ? { ...x, note: (e as Error).message } : x)) }
  })
  /** One small frame per shot, as the reel shows it. */
  const frames = async () => {
    const { reel, g, byId } = live.current, at = starts(reel), n = Math.min(30, reel.shots.length), cols = Math.min(8, n), w = Math.min(240, Math.floor(1520 / cols)), h = Math.round((w * 16) / 9), sheet = new OffscreenCanvas(cols * w, Math.ceil(n / cols) * (h + 24)), x = sheet.getContext('2d')!, one = new OffscreenCanvas(W / 2, H / 2), o = one.getContext('2d')!
    await loadFonts()
    x.fillStyle = '#222'; x.fillRect(0, 0, sheet.width, sheet.height); x.font = '600 17px sans-serif'; x.textBaseline = 'middle'; x.imageSmoothingQuality = 'high'
    for (let i = 0; i < n; i++) {
      draw(o, W / 2, H / 2, reel, g, g.time(at[i] + reel.shots[i].beats * 0.8), (s) => { const m = byId.get(s.media); return !m ? null : m.bitmap ? { image: m.bitmap, width: m.bitmap.width, height: m.bitmap.height } : m.video && m.video.readyState > 1 ? { image: m.video, width: m.width, height: m.height } : null }, (s) => byId.get(s.media)?.kind === 'clip')
      const X = (i % cols) * w, Y = Math.floor(i / cols) * (h + 24); x.fillStyle = '#fff'; x.fillText(`Shot ${i + 1}`, X + 4, Y + 12); x.drawImage(one, X + 1, Y + 24, w - 2, h - 2)
    }
    return sheet.convertToBlob({ type: 'image/jpeg', quality: 0.86 })
  }
  const advise = () => work('Claude is watching your reel…', async () => { const { media, reel, music, g } = live.current; setTips(await review(media, reel, music, g, notes.tip, { technique: notes.technique, idea: notes.idea, feedback: '' }, reel.shots.length ? await frames() : null)) })

  // ---------- selection ----------
  const shot = sel?.kind === 'shot' ? reel.shots.find((s) => s.id === sel.id) : undefined, words = sel?.kind === 'words' ? reel.words.find((w) => w.id === sel.id) : undefined, index = shot ? reel.shots.indexOf(shot) : -1, file = shot && byId.get(shot.media)
  const choose = (s: Sel) => {
    setSel(s)
    if (!s) return
    setTab(s.kind === 'shot' ? 'shot' : 'text')
    if (playing) return
    const a = s.kind === 'shot' ? at[reel.shots.findIndex((x) => x.id === s.id)] : reel.words.find((w) => w.id === s.id)!.at, b = s.kind === 'shot' ? a + reel.shots.find((x) => x.id === s.id)!.beats : a + reel.words.find((w) => w.id === s.id)!.beats, now = g.beat(time.current)
    if (now < a || now >= b) seek(s.kind === 'shot' ? (g.time(a) + g.time(b)) / 2 : g.time(b) - 0.25)
  }
  const setShot = (o: Partial<Shot>, key = '') => shot && edit((r) => ({ ...r, shots: r.shots.map((s) => (s.id === shot.id ? { ...s, ...o } : s)) }), key && key + shot.id)
  const setWords = (o: Partial<Words>, key = '') => words && edit((r) => ({ ...r, words: r.words.map((w) => (w.id === words.id ? { ...w, ...o } : w)) }), key && key + words.id)
  const drop = () => { if (shot) { edit((r) => ({ ...r, shots: r.shots.filter((s) => s.id !== shot.id) })); setSel(null) } else if (words) { edit((r) => ({ ...r, words: r.words.filter((w) => w.id !== words.id) })); setSel(null) } }
  const shift = (d: number) => edit((r) => { const s = [...r.shots], [x] = s.splice(index, 1); s.splice(index + d, 0, x); return { ...r, shots: s } })
  const write = () => { const n = total(reel), b = Math.min(Math.max(0, n - 2), Math.round(g.beat(time.current))), w = newWords({ at: b, beats: Math.max(1, Math.min(6, n - b)), style: reel.words[0]?.style ?? 'serif' }); edit((r) => ({ ...r, words: [...r.words, w] })); setSel({ kind: 'words', id: w.id }); setTab('text'); if (!playing) seek(g.time(w.at + w.beats) - 0.25) }

  // Drag on the picture moves the crop of the chosen shot.
  const grab = useRef<{ x: number; y: number; sx: number; sy: number } | null>(null)
  const frame = { onPointerDown: (e: PE) => { if (playing || !shot || shot.fit !== 'fill') return; e.currentTarget.setPointerCapture(e.pointerId); grab.current = { x: e.clientX, y: e.clientY, sx: shot.x, sy: shot.y } },
    onPointerMove: (e: PE) => { const a = grab.current; if (!a || !file || !shot) return; const b = e.currentTarget.getBoundingClientRect(), k = shot.zoom * Math.max(b.width / file.width, b.height / file.height), hx = b.width / 2 / (file.width * k), hy = b.height / 2 / (file.height * k), f = (v: number, h: number) => (h >= 0.5 ? 0.5 : Math.max(h, Math.min(1 - h, v))); setShot({ x: f(f(a.sx, hx) - (e.clientX - a.x) / (file.width * k), hx), y: f(f(a.sy, hy) - (e.clientY - a.y) / (file.height * k), hy) }, 'crop') },
    onPointerUp: () => { grab.current = null }, onPointerCancel: () => { grab.current = null } }

  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const t = e.target as HTMLElement
    if (!shown || document.querySelector('dialog[open]') || t.closest?.('input:not([type=range]):not([type=checkbox]),textarea,select')) return
    const k = e.key.toLowerCase(), used = () => e.preventDefault()
    if ((e.ctrlKey || e.metaKey) && k === 'z') { used(); if (e.shiftKey) redo(); else undo() } else if ((e.ctrlKey || e.metaKey) && k === 'y') { used(); redo() } else if (e.ctrlKey || e.metaKey || e.altKey) return
    else if (k === ' ' && !t.closest?.('button')) { used(); toggle() } else if (k === 'delete' || k === 'backspace') { used(); drop() }
    else if ((k === 'arrowleft' || k === 'arrowright') && !t.closest?.('input')) { used(); const d = k === 'arrowleft' ? -1 : 1, i = shot ? index + d : d > 0 ? 0 : reel.shots.length - 1; if (reel.shots[i]) choose({ kind: 'shot', id: reel.shots[i].id }) }
    else if (k === 't' && reel.shots.length) { used(); write() } else if (k === 'escape') { setExporting(false); setSel(null) }
  }
  const addRef = useRef(add); addRef.current = add
  useEffect(() => {
    const key = (e: KeyboardEvent) => keys.current(e), paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])]; if (shownRef.current && f.length) { e.preventDefault(); addRef.current(f) } }
    addEventListener('keydown', key); addEventListener('paste', paste)
    return () => { removeEventListener('keydown', key); removeEventListener('paste', paste) }
  }, [])
  const shownRef = useRef(shown); shownRef.current = shown

  const photos = media.filter((m) => m.kind === 'photo').length, clips = media.filter((m) => m.kind === 'clip' && !m.still).length, some = reel.shots.length > 0
  const inherit = shots.length > 0 && <button className="link text-left" disabled={!!busy} onClick={() => fromRoll(async () => {})}>{shots.length === 1 ? 'Add the photo open in Photo, with its edit' : `Add the ${shots.length} photos open in Photo, with their edits`}</button>
  const tabs: [Tab, string][] = [['create', 'Create'], ['shot', 'Shot'], ['text', 'Text'], ['music', 'Music'], ['look', 'Look']]
  useEffect(() => { if (shown) nudge() })
  const wait = busy && <div><Busy>{busy}</Busy>{canStop && <button className="link mt-1" onClick={() => baking.current?.abort()}>Stop, and keep the ones that are ready</button>}</div>
  const choice = <Files label="Choose photos and clips" multiple accept=".raf,.RAF,.jpg,.jpeg,.png,.webp,video/*" onFiles={add} className={shots.length ? 'quiet' : 'btn-main !px-6 !py-3'}>{shots.length ? 'Choose other files' : 'Choose photos and clips'}</Files>
  return (
    <main hidden={!shown} className="edit" data-roll="false" data-side={side && some} aria-label="Video" onDragOver={(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(true) }} onDragLeave={(e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(false); add([...e.dataTransfer.files]) }}>
      <Head spaces={spaces} left={<>
        <IconButton icon="undo" label="Undo" keys="Ctrl Z" disabled={!past.current.length} onClick={undo} />
        <IconButton icon="redo" label="Redo" keys="Ctrl Shift Z" className="wide" disabled={!next.current.length} onClick={redo} />
        <p className="name num" data-reel-info>{some ? `${dur.toFixed(1)} s, ${reel.shots.length} ${reel.shots.length === 1 ? 'shot' : 'shots'}${music ? `, ${Math.round(music.bpm)} BPM` : ''}` : ''}</p></>}>
        <button className={`narrow wide rounded-full px-3 py-2 font-medium ${guides ? 'bg-raised text-powder' : 'text-dim hover:text-ink'}`} aria-pressed={guides} onClick={() => setGuides(!guides)}>Safe area</button>
        {keysButton}
        <button data-reel-export className="btn-main ml-1.5" disabled={!some} aria-expanded={exporting} onClick={() => { stop(); setExporting(!exporting) }}>Export</button>
        {exporting && some && <Exporter reel={reel} media={media} music={music} onClose={() => setExporting(false)} />}
      </Head>
      <div className="stage" style={{ containerType: 'size' }}>
        <div className={`absolute top-1/2 left-1/2 -translate-1/2 overflow-hidden bg-black ${some ? '' : 'hidden'} ${shot?.fit === 'fill' && !playing ? 'cursor-move touch-none' : ''}`} style={{ height: 'min(calc(100cqh - 16px), calc((100cqw - 24px) * 16 / 9))', aspectRatio: '9 / 16' }} {...frame}>
          <canvas ref={canvas} width={W} height={H} className="size-full" aria-label="Preview of the reel" />
          {guides && <div className="pointer-events-none absolute inset-0" aria-hidden><span className="narrow absolute inset-x-0 top-0 h-[11%] border-b border-dashed border-white/70 bg-black/35 p-1 text-white">Instagram shows its own buttons here</span><span className="absolute inset-x-0 bottom-0 h-[20%] border-t border-dashed border-white/70 bg-black/35" /><span className="absolute right-0 bottom-[20%] h-[26%] w-[13%] border border-r-0 border-dashed border-white/70 bg-black/35" /></div>}
        </div>
        {some && <div className="alerts">{wait || (error && <div><Notice bad>{error}</Notice></div>)}</div>}
      </div>
      <section className="dock" aria-label="Timeline and tools">
        {some ? <div className="panel"><Timeline reel={reel} media={byId} music={music} g={g} sel={sel} playhead={(el) => { head.current = el; if (el) el.style.transform = `translateX(${g.beat(time.current) * Number(el.dataset.px)}px)` }} onSel={choose} onSeek={(b) => seek(g.time(b))} onReel={edit} onMusic={() => { setTab('music'); setSide(true) }} /></div> : <div className="panel" />}
        <Tabs label="Reel" tabs={tabs} now={tab} onGo={(t) => { setSide(!(side && tab === t && narrow())); setTab(t) }}
          start={<span className="flex items-center gap-3"><button className="flex items-center gap-2 py-2 font-medium" disabled={!some} onClick={toggle} title="Space"><svg viewBox="0 0 12 12" width="12" height="12" fill="currentColor" aria-hidden><path d={playing ? 'M2 1h3v10H2zM7 1h3v10H7z' : 'M2 .8 11 6l-9 5.200z'} /></svg>{playing ? 'Pause' : 'Play'}</button><span className="num wide narrow text-dim"><span ref={stampEl} data-clock>0:00.0</span> / {clock(dur)}</span></span>}
          end={<button aria-expanded={side} onClick={() => setSide(!side)}>{side ? 'Hide options' : 'Options'}</button>} />
      </section>
      {!some && <section className={`blue ${over ? 'over' : ''}`} aria-label="Make a reel">
        {spaces}
        <div className="hero"><h1>Cut a reel</h1><div className="act">
          <p>{shots.length > 1 ? `Your ${shots.length} photos, with their edits, on the beat, in one go. Then change anything you like.` : 'Your photos and short clips, on the beat, in one go. Then change anything you like.'}</p>
          {busy ? <div className="mt-4"><Busy>{busy}</Busy></div> : <div className="go">{shots.length > 0 && <><button className="btn-main !px-6 !py-3" onClick={() => fromRoll(() => create())}>Create with Claude</button><button className="quiet" onClick={() => fromRoll(quick)}>Quick cut</button></>}{choice}</div>}
          {!busy && error && <Notice bad>{error}</Notice>}
        </div></div>
        <Steps steps={REEL_STEPS} still={!shown} />
      </section>}
      <Side label="Reel options" on={side && some} onClose={() => setSide(false)}><div role="tabpanel" aria-label={tab}>
            {tab === 'create' && <>
              <Section title="Photos and clips">
                <p className="mb-2 text-dim">{media.length ? `${photos} ${photos === 1 ? 'photo' : 'photos'}${clips ? `, ${clips} ${clips === 1 ? 'clip' : 'clips'}` : ''}. Drag them in the timeline to change the order.` : 'Nothing added yet.'}</p>
                <Files label="Add photos and clips" multiple accept=".raf,.RAF,.jpg,.jpeg,.png,.webp,video/*" onFiles={add}>Add photos and clips</Files>
                {some && inherit && <p className="mt-2">{inherit}</p>}
              </Section>
              <Section title="Copy a reference video">
                {recording ? <div role="status"><Busy>{recording}</Busy><button className="btn mt-3" onClick={() => recStop.current?.abort()}>Cancel</button></div> : cutting ? <Trim key={cutting.name + cutting.size + cutting.lastModified} file={cutting} busy={!!busy} onUse={(a, z) => study(cutting, a, z)} onCancel={() => setCutting(null)} /> : ref ? <>
                  <img src={ref.strip} alt={`Frames of ${ref.name}`} className="w-full rounded-sm" />
                  <p className="num mt-2">{ref.cuts.length === 1 ? 'One shot, no cuts' : `${ref.cuts.length} shots, ${(ref.secs / ref.cuts.length).toFixed(1)} s each on average`}{ref.music ? `, ${Math.round(ref.music.bpm)} BPM` : ', no music found'}</p>
                  {ref.cut && <p className="text-dim">Only its first minute is used.</p>}
                  {ref.reading?.summary && <p className="mt-2 text-dim">{ref.reading.summary}</p>}
                  {ref.note && <div className="mt-2"><Notice>The cuts and the rhythm were measured, but Claude could not describe the style: {ref.note}</Notice></div>}
                  {ref.music && <label className="mt-3 flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={useSound} onChange={(e) => setUseSound(e.target.checked)} />Use its sound, so the cuts land in the same places</label>}
                  <label className="mt-2 flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={useColours} onChange={(e) => setUseColours(e.target.checked)} />Match its colours on my photos</label>
                  <div className="mt-3 flex gap-2"><Files label="Choose another reference video" accept="video/*" onFiles={(f) => f[0] && setCutting(f[0])}>Use another</Files>{rec?.kind === 'record' && <button className="btn" disabled={!!busy} onClick={capture}>Record another</button>}<button className="btn" onClick={() => { URL.revokeObjectURL(ref.strip); setRef(null) }}>Remove</button></div>
                </> : <div onDrop={(e) => { const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('video/')); if (!f) return; e.preventDefault(); e.stopPropagation(); setOver(false); setCutting(f) }} className="rounded-2xl bg-panel p-4">
                  <p className="mb-2 text-dim">Drop a reel you like here. Its cuts, rhythm, movement, text style and colours are used on your own photos.</p>
                  <div className="flex flex-wrap gap-2">{rec?.kind === 'record' && <button className="btn-main" disabled={!!busy} onClick={capture}>Record my screen</button>}<Files label="Choose a reference video" accept="video/*" onFiles={(f) => f[0] && setCutting(f[0])}>Choose a video</Files></div>
                  {rec?.kind === 'record' ? <p className="mt-2 text-dim">Open the reel in your browser first and leave it paused. This window steps aside, you draw a box around the reel, and the recording comes in by itself.</p>
                    : <p className="mt-2 text-dim">A link does not work here. Press Windows + Shift + R to record the reel from your screen, then drop the file.</p>}
                  {(rec?.kind === 'install' || rec?.kind === 'open') && <div className="mt-4"><p className="mb-2 text-dim">Installed as an app, this page gets a button that opens the recorder and brings the recording in. The app will ask to run programs and read your files; that is for opening the recorder and finding the video.</p><button className="btn" onClick={install}>{rec.kind === 'open' ? 'Open the app' : 'Install as app'}</button></div>}
                </div>}
              </Section>
              <Section title="Tell Claude what you want">
                <Segments label="Instructions" value={topic} options={TOPICS.map(([t, n]) => [t, t !== 'tip' && notes[t].trim() ? `${n} ✓` : n])} onChange={setTopic} />
                <label htmlFor={`reel-${topic}`} className="mt-2 block font-semibold">{HINTS[topic][0]}</label>
                <p className="text-dim">{HINTS[topic][1]}</p>
                <textarea key={topic} id={`reel-${topic}`} rows={topic === 'tip' ? 2 : 5} className="field mt-2 resize-y select-text" value={notes[topic]} onChange={(e) => note(topic, e.target.value)} />
                {topic === 'tip' ? <>
                  <button className="btn-main mt-3 w-full py-2" disabled={!media.length || !!busy} onClick={advise}>Ask Claude for feedback</button>
                  {tips && <div className="mt-4">{tips.good && <p className="text-dim">{tips.good}</p>}<ul className="mt-2 space-y-3">{tips.tips.map((t) => <li key={t.title + t.text}><p className="font-semibold">{t.title}</p><p className="select-text">{t.text}</p></li>)}</ul>
                    <button className="btn mt-4 w-full" disabled={!!busy} onClick={() => create(tips.tips.map((t) => `${t.title}: ${t.text}`).join(' '))}>Remake the reel with this feedback</button></div>}
                </> : <>
                  <div className="mt-3"><span className="text-dim">Length</span><Segments label="Length" value={seconds} options={[['0', 'Auto'], ['10', '10 s'], ['15', '15 s'], ['20', '20 s'], ['30', '30 s']]} onChange={setSeconds} /></div>
                  <label className="mt-2 flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={move3d} onChange={(e) => setMove3d(e.target.checked)} />Make the photos move in 3D</label>
                  <button className="btn-main mt-3 w-full py-2" disabled={!media.length || !!busy} onClick={() => create()}>{ref ? 'Create the reel in this style' : 'Create the reel with Claude'}</button>
                  <button className="btn mt-2 w-full" disabled={!media.length || !!busy} onClick={quick}>{ref ? 'Copy only its cuts, without AI' : 'Quick cut, without AI'}</button>
                  <p className="mt-2 text-dim">{media.length ? 'Claude follows both Technique and Idea. The new reel replaces the one you have, and Undo brings it back.' : 'Add photos first.'}</p>
                </>}
              </Section>
              {plan && <PlanView plan={plan} busy={!!busy} onClip={(s, f) => { add(f, { ai: true, before: s.before }); setPlan((p) => p && { ...p, scenes: p.scenes.filter((x) => x !== s) }) }} />}
            </>}
            {tab === 'look' && <>
              <Section title="Look">
                <Pick label="Film recipe" value={reel.look} options={[['', 'None, as the files are'], ...(ref || reel.look === REFERENCE ? [[REFERENCE, 'Colours of the reference video'] as [string, string]] : []), ...[...RECIPES, ...SIMS].map((r) => [r.name, r.name] as [string, string])]} onChange={(look) => { if (look === REFERENCE && ref) colours.current = ref.colours; edit((r) => ({ ...r, look })); relook(look) }} />
                <p className="mt-2 text-dim">Goes on every photo. Clips, moving photos, and photos brought from the Photo tab, stay as they are.</p>
                <label className="mt-3 flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={reel.pulse} onChange={(e) => edit((r) => ({ ...r, pulse: e.target.checked }))} />Small bump on every beat</label>
              </Section>
              <Section title="Moving photos">
                <p className="mb-2 text-dim">Turns the photos into short filmed shots, with depth, a walking camera and wind on green plants. Up to 3 seconds each.</p>
                <button className="btn" disabled={!!busy || !reel.shots.some(isPhoto)} onClick={() => work('Loading the depth model…', animate)}>Make all photos move</button>
              </Section>
            </>}
            {tab === 'shot' && (shot && file ? <>
              <Section title={`Shot ${index + 1} of ${reel.shots.length}`}>
                <p className="mb-3 truncate text-dim" title={file.name}>{file.name}</p>
                <div className="space-y-2">
                  <div className="grid grid-cols-[6.6rem_1fr] items-center gap-2"><span className="text-dim">Length</span><span className="flex items-center gap-1"><IconButton icon="minus" label="One beat shorter" disabled={shot.beats < 2} onClick={() => setShot({ beats: shot.beats - 1 })} /><span className="num min-w-24 text-center">{shot.beats} {shot.beats === 1 ? 'beat' : 'beats'}, {(g.time(at[index + 1]) - g.time(at[index])).toFixed(1)} s</span><IconButton icon="plus" label="One beat longer" onClick={() => setShot({ beats: shot.beats + 1 })} /></span></div>
                  <Pick label="Movement" value={shot.motion} options={MOTIONS} onChange={(motion) => setShot({ motion })} />
                  <Pick label="Comes in with" value={shot.enter} options={ENTERS} onChange={(enter) => setShot({ enter })} />
                  <Pick label="Framing" value={shot.fit} options={FITS} onChange={(fit) => setShot({ fit })} />
                  <Slider label="Zoom" value={shot.zoom} min={1} max={2.5} step={0.05} reset={1} onChange={(zoom) => setShot({ zoom }, 'zoom')} />
                  {file.kind === 'clip' && <Slider label="Start at" value={shot.from} min={0} max={Math.max(0.1, file.duration - 0.3)} step={0.05} reset={0} onChange={(from) => setShot({ from }, 'from')} />}
                </div>
                {shot.fit === 'fill' && <p className="mt-2 text-dim">Drag the picture to choose what stays in frame.</p>}
                {file.kind === 'clip' && g.time(at[index + 1]) - g.time(at[index]) > file.duration - shot.from + 0.05 && <div className="mt-2"><Notice>The clip ends before the shot does, so its last picture holds. Make the shot shorter, or start the clip earlier.</Notice></div>}
                {file.kind === 'clip' && !file.still && <label className="mt-3 flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={file.ai} onChange={(e) => setMedia(media.map((m) => (m.id === file.id ? { ...m, ai: e.target.checked } : m)))} />Made with AI</label>}
              </Section>
              {(file.kind === 'photo' || file.still) && <Section title="Moving photo">
                <p className="mb-2 text-dim">{file.still ? 'This photo moves in 3D.' : 'Walk into the photo, step back, slide sideways, or let the wind move its flowers.'}</p>
                <div className="flex flex-wrap gap-2"><button className="btn" disabled={!!busy} onClick={inMotion}>{file.still ? 'Change the movement' : 'Make it move in 3D'}</button>{file.still && <button className="btn" onClick={back}>Back to the still photo</button>}</div>
              </Section>}
              <Section title="Arrange"><div className="flex flex-wrap gap-2">
                <button className="btn" disabled={!index} onClick={() => shift(-1)}>Move earlier</button><button className="btn" disabled={index === reel.shots.length - 1} onClick={() => shift(1)}>Move later</button>
                <button className="btn" onClick={() => edit((r) => ({ ...r, shots: [...r.shots.slice(0, index + 1), { ...shot, id: crypto.randomUUID() }, ...r.shots.slice(index + 1)] }))}>Duplicate</button><button className="btn" onClick={drop}>Remove shot</button>
                <button className="btn" onClick={() => remove(file.id)}>Remove file</button></div></Section>
            </> : <p className="text-dim">Choose a shot in the timeline to change its length, movement, framing and how it comes in.</p>)}
            {tab === 'text' && <>
              {words ? <Section title="Text">
                <textarea id="reel-text" rows={3} aria-label="Text on screen" className="field resize-y" value={words.text} onChange={(e) => setWords({ text: e.target.value }, 'text')} />
                <div className="mt-2 space-y-2">
                  <div><span className="text-dim">Style</span><Segments label="Style" value={words.style} options={STYLES} onChange={(style) => setWords({ style })} /></div>
                  <div><span className="text-dim">Position</span><Segments label="Position" value={words.place} options={PLACES} onChange={(place) => setWords({ place })} /></div>
                  <Pick label="Animation" value={words.anim} options={ANIMS} onChange={(anim) => setWords({ anim })} />
                  <Slider label="Size" value={words.size} min={50} max={180} reset={100} onChange={(size) => setWords({ size }, 'size')} />
                </div>
                <div className="mt-3 flex gap-2"><button className="btn" onClick={() => edit((r) => ({ ...r, words: r.words.map((w) => ({ ...w, style: words.style, anim: words.anim, size: words.size })) }))}>Use this style for all text</button><button className="btn" onClick={drop}>Remove</button></div>
              </Section> : <p className="text-dim">{reel.words.length ? 'Choose a line of text in the timeline to change it.' : 'No text yet.'}</p>}
              <button className="btn mt-4" disabled={!some} onClick={write}>Add text here</button>
            </>}
            {tab === 'music' && <>
              <Section title="Track">
                {music ? <><p className="truncate font-semibold" title={music.name}>{music.name}</p><p className="num text-dim">{Math.round(music.bpm)} beats a minute, {clock(music.buffer.duration)}</p></> : <p className="text-dim">No music yet. The cuts use {reel.bpm} beats a minute.</p>}
                <div className="mt-3 flex flex-wrap gap-2"><Files label="Choose a music file" accept="audio/*,.mp3,.m4a,.wav" onFiles={(f) => f[0] && loadMusic(f[0])}>{music ? 'Use another file' : 'Choose a music file'}</Files>{music && <button className="btn" onClick={() => { live.current.music = null; setMusic(null) }}>Remove</button>}</div>
                <p className="mt-2 text-dim">The page finds the beats and starts at the strongest part.</p>
              </Section>
              {music && <Section title="Fit">
                <Slider label="Start at beat" value={reel.start} min={0} max={Math.max(1, music.beats.length - 9)} step={1} reset={music.best} onChange={(start) => edit((r) => ({ ...r, start }), 'start')} />
                <Slider label="Volume" value={reel.volume} min={0} max={100} reset={90} onChange={(volume) => edit((r) => ({ ...r, volume }), 'volume')} />
                {!music.built && <><p className="mt-2 text-dim">If the cuts feel twice as fast or slow as the music:</p><div className="mt-1 flex gap-2"><button className="btn" onClick={() => { const m = respace(music, 'half'); setMusic(m); edit((r) => ({ ...r, start: Math.floor(r.start / 2) })) }}>Half the beats</button><button className="btn" onClick={() => { const m = respace(music, 'double'); setMusic(m); edit((r) => ({ ...r, start: r.start * 2 })) }}>Double the beats</button></div></>}
              </Section>}
              <Section title="Plain tracks made here">
                <p className="mb-2 text-dim">Simple and free to use. Good for trying a cut.</p>
                <div className="space-y-1">{KITS.map((k) => <button key={k.name} disabled={!!busy} aria-pressed={music?.built && music.name === k.name} onClick={() => work('Making the track…', async () => useTrack(await makeTrack(k)))} className={`flex w-full items-baseline justify-between gap-2 py-2.5 text-left font-medium ${music?.built && music.name === k.name ? 'text-powder' : 'hover:text-powder'}`}><span>{k.name}</span><span className="narrow text-dim">{k.about}, {k.bpm}</span></button>)}</div>
              </Section>
              <Section title="Using a trending song"><p className="text-dim">Load the song here so the cuts follow it, then export without music and add the same song in Instagram. That way Instagram credits it, and the reel shows up under that audio.</p></Section>
            </>}
      </div></Side>
      {over && <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-black/60"><p className="rounded-full bg-powder px-8 py-4 text-2xl font-medium text-raven">Drop photos, clips or music</p></div>}
    </main>
  )
}

/** Chooses the part of a reference to copy. The still seconds at both ends of a recording are left out from the start. */
function Trim({ file, busy, onUse, onCancel }: { file: File; busy: boolean; onUse: (from: number, to: number) => void; onCancel: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]), video = useRef<HTMLVideoElement>(null), touched = useRef(false)
  const [long, setLong] = useState(0), [from, setFrom] = useState(0), [to, setTo] = useState(0), [note, setNote] = useState(''), [bad, setBad] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    findEnds(file, c.signal).then((e) => { if (e && !touched.current && !c.signal.aborted && e[1] - e[0] >= 1) { setFrom(e[0]); setTo(e[1]); if (video.current) video.current.currentTime = e[0]; if (e[0] > 0 || (video.current && e[1] < video.current.duration - 0.1)) setNote('The still seconds at the ends were left out. Change them if that is not right.') } })
    return () => c.abort()
  }, [file])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  const show = (t: number) => { const v = video.current; if (v) { v.pause(); v.currentTime = t } }
  return <div>
    <video ref={video} src={url} playsInline controls className="max-h-72 w-full rounded-sm bg-black" aria-label="Reference video" onError={() => setBad(true)} onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d)) { setLong(d); setTo((t) => t || d) } }}
      onPlay={(e) => { const v = e.currentTarget; if (v.currentTime < from - 0.05 || v.currentTime >= to - 0.05) v.currentTime = from }} onTimeUpdate={(e) => { const v = e.currentTarget; if (!v.paused && to && v.currentTime >= to) { v.pause(); v.currentTime = from } }} />
    {bad && <div className="mt-2"><Notice bad>This browser cannot play this video. Use an MP4 with H.264.</Notice></div>}
    {long > 0 && <div className="mt-2">
      <Slider label="Start" value={from} min={0} max={Math.max(0.1, long - 1)} step={0.05} reset={0} onChange={(v) => { touched.current = true; setFrom(v); if (to < v + 1) setTo(Math.min(long, v + 1)); show(v) }} />
      <Slider label="End" value={to} min={Math.min(1, long)} max={long} step={0.05} reset={long} onChange={(v) => { touched.current = true; setTo(v); if (from > v - 1) setFrom(Math.max(0, v - 1)); show(v) }} />
      <p className="num mt-1 text-dim">{(to - from).toFixed(1)} s.{to - from > 60 ? ' Only the first minute is used.' : ''} {note}</p></div>}
    <div className="mt-3 flex gap-2"><button className="btn-main" disabled={busy || bad || !long} onClick={() => onUse(from, to)}>Use this part</button><button className="btn" onClick={onCancel}>Cancel</button></div>
  </div>
}

function PlanView({ plan, busy, onClip }: { plan: Plan; busy: boolean; onClip: (s: Scene, f: File[]) => void }) {
  const post = `${plan.caption}${plan.tags.length ? `\n\n${plan.tags.map((t) => '#' + t).join(' ')}` : ''}`
  return <>
    {plan.why && <Section title="Why Claude cut it this way"><p>{plan.why}</p>{plan.music && <p className="mt-2 text-dim">Music that would suit it: {plan.music}</p>}</Section>}
    {plan.scenes.length > 0 && <Section title="AI scenes you could add">
      <p className="text-dim">This page cannot generate video. Paste a prompt into a video generator, then add the clip here. It goes in the right place by itself.</p>
      {plan.scenes.map((s) => { const text = `${s.prompt} ${UNSEEN} About ${Math.round(s.seconds)} seconds.`; return <div key={s.prompt} className="mt-3 rounded-2xl bg-panel p-4"><p className="select-text">{text}</p><div className="mt-2 flex items-center gap-4"><Copy text={text}>Copy the prompt</Copy>{!busy && <Files label="Add the generated clip" accept="video/*" className="link" onFiles={(f) => f.length && onClip(s, f)}>Add the clip</Files>}</div></div> })}
    </Section>}
    {plan.caption && <Section title="Text for the post"><p className="whitespace-pre-line select-text">{post}</p><div className="mt-2"><Copy text={post}>Copy</Copy></div></Section>}
  </>
}

function Exporter({ reel, media, music, onClose }: { reel: Reel; media: Media[]; music: Music | null; onClose: () => void }) {
  const [sound, setSound] = useState(true), [part, setPart] = useState<number | null>(null), [done, setDone] = useState<Blob | null>(null), [note, setNote] = useState(''), [bad, setBad] = useState('')
  const stop = useRef<AbortController | null>(null), ai = media.some((m) => m.ai && reel.shots.some((s) => s.media === m.id))
  useEffect(() => () => stop.current?.abort(), [])
  useEffect(() => setDone(null), [reel, sound, music])
  useEffect(() => {
    if (part !== null) return
    const away = (e: Event) => { if (!(e.target as HTMLElement).closest?.('[data-reel-export]')) onClose() }
    addEventListener('pointerdown', away)
    return () => removeEventListener('pointerdown', away)
  }, [part, onClose])
  const save = async (b: Blob) => {
    setBad('')
    try { const d = await downloadsReady; if (!d) throw new Error('This view cannot save files. Open the page on claude.ai in a browser.'); await d.save({ filename: 'reel.mp4', data: b }); setNote('Saved reel.mp4.') }
    catch (e) { const code = (e as { code?: string }).code; if (code !== 'declined') setBad(code ? 'The video could not be saved. Try again.' : (e as Error).message) }
  }
  const go = async () => {
    setBad(''); setNote(''); setPart(0); stop.current = new AbortController()
    try { const b = await makeVideo(reel, media, music, sound, setPart, stop.current.signal); setDone(b); setPart(null); await save(b) } catch (e) { if ((e as Error).name !== 'AbortError') setBad((e as Error).message); setPart(null) }
  }
  return (
    <div className="pop rise" role="group" aria-label="Export the reel" data-reel-export>
      <div className="flex items-start justify-between"><p><span className="font-semibold">MP4 for Instagram</span><span className="block text-dim">1080 × 1920, 30 frames a second</span></p><IconButton icon="close" label="Close export" onClick={onClose} /></div>
      {music && <label className="mt-3 flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={sound} disabled={part !== null} onChange={(e) => setSound(e.target.checked)} />Include the music</label>}
      {music && !sound && <p className="mt-1 text-dim">Add the song in Instagram and start it at {clock(music.beats[Math.min(reel.start, music.beats.length - 1)] ?? 0)}, so the cuts land on the beat.</p>}
      {music && sound && !music.built && <p className="mt-1 text-dim">Instagram may mute a reel with a song you have no rights to. Exporting without it and adding the song in Instagram avoids that.</p>}
      {ai && <div className="mt-3"><Notice>This reel has an AI clip. Turn on the AI label when you post it.</Notice></div>}
      {part !== null ? <div className="mt-4" role="status"><div className="h-1 bg-line"><div className="h-full bg-powder" style={{ width: `${part * 100}%` }} /></div><div className="mt-2 flex justify-between"><span className="num text-dim">Making the video, {Math.round(part * 100)}%. Keep this tab open.</span><button className="link" onClick={() => stop.current?.abort()}>Stop</button></div></div>
        : done ? <button className="btn-main mt-4 w-full" onClick={() => save(done)}>Save the video ({(done.size / 1e6).toFixed(0)} MB)</button> : <button className="btn-main mt-4 w-full" onClick={go}>Make the video</button>}
      {note && <p role="status" className="mt-2">{note}</p>}
      {bad && <div className="mt-3"><Notice bad>{bad}</Notice></div>}
    </div>
  )
}
