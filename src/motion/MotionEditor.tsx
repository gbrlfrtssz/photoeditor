import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent as PE, type ReactNode } from 'react'
import { Art, frameArt, moveArt } from '../art'
import { Head, Tabs } from '../chrome'
import Dial, { Names, type Knob } from '../Dial'
import { useStrip } from '../Looks'
import { Mark, nudge } from '../pencil'
import Roll, { type Shot } from '../Roll'
import { downloadsReady, sampleReady } from '../claude'
import { Busy, Notice } from '../ui'
import { clamp, Stage } from './engine'
import { bake, cameraAt, fitOf, hasPlants, MOVES, open3d, paint, plants, START, suggest, type Job, type Scene, type Settings } from './session'

const SHAPES: [string, string][] = [['original', 'Original'], ['0.5625', '9:16, reel'], ['0.8', '4:5'], ['1', '1:1']]
type Tab = 'Camera' | 'Movement' | 'Wind' | 'Frame'
const TABS: Tab[] = ['Camera', 'Movement', 'Wind', 'Frame'], hundred = { min: 0, max: 100 }
const KNOBS: Knob[] = [{ key: 'distance', label: 'Distance', ...hundred, reset: 50 }, { key: 'secs', label: 'Length', min: 1, max: 3, reset: 3, unit: 0.05, big: 10, snap: 0.5, suffix: ' s' }, { key: 'walk', label: 'Walking sway', ...hundred, reset: 30 }, { key: 'relief', label: 'Depth', ...hundred, reset: 100 }]
const WIND: Knob = { key: 'wind', label: 'Wind strength', ...hundred }, BRUSH: Knob = { key: 'brush', label: 'Brush size', min: 3, max: 40, reset: 12 }
/** One photo, filmed. The photo stays open while other workspaces are in use. */
export default function MotionEditor({ spaces, keysButton, shots, current, fileOf, onAdd, shown, job, openPhoto, onReel }: { spaces: ReactNode; keysButton: ReactNode; shots: Shot[]; current: string; fileOf: (id: string) => Promise<File>; onAdd: () => void; shown: boolean; job: Job | null; openPhoto: (() => Promise<File>) | null; onReel: (f: File, shot?: string) => void }) {
  const [scene, setScene] = useState<Scene | null>(null), [s, setS] = useState<Settings>(START), [name, setName] = useState(''), [shot, setShot] = useState<string>()
  const [busy, setBusy] = useState(''), [part, setPart] = useState<number | null>(null), [error, setError] = useState(''), [why, setWhy] = useState(''), [over, setOver] = useState(false)
  const [tool, setTool] = useState<'' | 'brush' | 'erase'>(''), [tab, setTab] = useState<Tab>('Camera'), [knob, setKnob] = useState('distance'), [sizing, setSizing] = useState(false), [mine, setMine] = useState(''), [brush, setBrush] = useState(12), [showDepth, setShowDepth] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), ring = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), stage = useRef<Stage | null>(null), mask = useRef<Float32Array>(new Float32Array(1)), began = useRef(0), touched = useRef(false), turn = useRef(0), stop = useRef<AbortController | null>(null)
  const fit = scene && fitOf(scene, s), live = useRef({ scene, s, fit, tool, showDepth, part }); live.current = { scene, s, fit, tool, showDepth, part }
  const set = (o: Partial<Settings>, again = false) => { touched.current = true; setS((x) => ({ ...x, ...o })); if (again) began.current = performance.now() }
  const now = () => Math.min(live.current.s.secs, ((performance.now() - began.current) / 1000) % (live.current.s.secs + 0.6))

  const open = useCallback(async (file: Blob, title: string, o: Partial<Settings> = {}, forShot?: string) => {
    const id = ++turn.current
    setError(''); setWhy(''); setBusy('Opening the photo…'); setTool(''); setMine('')
    try {
      const next = await open3d(file, (t) => id === turn.current && setBusy(t))
      if (id !== turn.current) { next.photo.close(); return }
      stage.current ??= new Stage(canvas.current!)
      stage.current.load(next)
      const m = plants(next)
      mask.current = m; stage.current.mask(m)
      live.current.scene?.photo.close()
      const first = { ...START, wind: hasPlants(m) ? 35 : 0, focus: next.middle, ...o }
      setScene(next); setS(first); setName(title.replace(/\.\w+$/, '')); setShot(forShot); setBusy(''); began.current = performance.now(); touched.current = false
      if (!(await sampleReady) || id !== turn.current) return
      setWhy('Claude is looking for the move that suits it…')
      const copy = Float32Array.from(m)
      try {
        const r = await suggest(next, copy)
        if (id !== turn.current || touched.current) { if (id === turn.current) setWhy(''); return }
        mask.current = copy; stage.current.mask(copy)
        setS((x) => ({ ...x, ...r.set })); setWhy(r.why); began.current = performance.now()
      } catch { if (id === turn.current) setWhy('') }
    } catch (e) { if (id === turn.current) { setBusy(''); setError((e as Error).message) } }
  }, [])
  useEffect(() => { if (job) open(job.file, job.name, { shape: job.shape, centre: job.centre, tight: job.tight, secs: job.secs }, job.shot) }, [job])
  const take = (l: FileList | null | undefined) => { const f = [...(l ?? [])].find((x) => x.type.startsWith('image/') || /\.raf$/i.test(x.name)); if (f) open(f, f.name) }
  const takeRef = useRef(take); takeRef.current = take
  useEffect(() => {
    if (!shown) return
    const paste = (e: ClipboardEvent) => takeRef.current(e.clipboardData?.files)
    addEventListener('paste', paste)
    let id = 0
    const go = () => {
      const { scene, s, fit, tool, showDepth, part } = live.current, c = canvas.current, b = box.current
      if (scene && fit && c && b && stage.current && part === null && !document.hidden) {
        const h = Math.min(b.clientWidth / fit.aspect, b.clientHeight), w = h * fit.aspect, W = Math.max(2, Math.round(Math.min(1920, w * Math.min(2, devicePixelRatio || 1)))), H = Math.max(2, Math.round(W / fit.aspect))
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
        c.style.width = `${w}px`; c.style.height = `${h}px`
        paint(stage.current, scene, s, fit, tool ? s.secs / 2 : now(), { showDepth, showMask: !!tool })
      }
      id = requestAnimationFrame(go)
    }
    id = requestAnimationFrame(go)
    return () => { cancelAnimationFrame(id); removeEventListener('paste', paste) }
  }, [shown])

  // ---------- on the picture: brush, crop, and the point that stays still ----------
  /** Where a point of the preview lies in the photo, 0..1. */
  const spot = (e: PE): [number, number] => {
    const b = e.currentTarget.getBoundingClientRect(), A = scene!.photo.width / scene!.photo.height, f = fit!, x = ((e.clientX - b.left) / b.width - 0.5) * f.crop[0] + f.pan[0], y = (0.5 - (e.clientY - b.top) / b.height) * f.crop[1] + f.pan[1], c = cameraAt(scene!, s, tool ? s.secs / 2 : now()), X = x / f.zoom - c.look[0], Y = y / f.zoom - c.look[1]
    let u = X / A + 0.5, v = 0.5 - Y
    for (let i = 0; i < 4; i++) { const inv = 1 + (0.2 + 0.8 * depthAt(u, v) - 1) * (s.relief / 100), g = 1 - c.t[2] * inv; u = (X * g + c.t[0] * (inv - c.focus)) / A + 0.5; v = 0.5 - (Y * g + c.t[1] * (inv - c.focus)) }
    return [u, v]
  }
  const depthAt = (u: number, v: number) => scene!.depth[clamp(Math.floor(v * scene!.h), 0, scene!.h - 1) * scene!.w + clamp(Math.floor(u * scene!.w), 0, scene!.w - 1)]
  const held = useRef<{ x: number; y: number; pan: [number, number]; moved: boolean } | null>(null), due = useRef(0)
  const newMask = () => { touched.current = true; due.current ||= requestAnimationFrame(() => { due.current = 0; stage.current?.mask(mask.current) }) }
  const dab = (e: PE) => {
    const [u, v] = spot(e), { w, h } = scene!, r = (brush / 100) * Math.min(w, h), cx = u * w, cy = v * h, m = mask.current
    for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(h, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(w, cx + r); x++) { const f = clamp((1 - Math.hypot(x - cx, y - cy) / r) * 1.8), i = y * w + x; m[i] = tool === 'erase' ? Math.min(m[i], 1 - f) : Math.max(m[i], f) }
    newMask()
  }
  const cropped = s.shape !== 'original' || s.tight > 1
  const hand = {
    onPointerDown: (e: PE) => { if (!scene || !fit || part !== null || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); held.current = { x: e.clientX, y: e.clientY, pan: [fit.free[0] ? fit.pan[0] / fit.free[0] : 0, fit.free[1] ? fit.pan[1] / fit.free[1] : 0], moved: false }; if (tool) dab(e) },
    onPointerMove: (e: PE) => {
      if (!scene || !fit) return
      const c = e.currentTarget as HTMLElement
      if (tool) { const b = box.current!.getBoundingClientRect(), d = ((c.clientHeight / fit.crop[1]) * fit.zoom * Math.min(1, scene.photo.width / scene.photo.height) * brush) / 50; Object.assign(ring.current!.style, { left: `${e.clientX - b.left}px`, top: `${e.clientY - b.top}px`, width: `${d}px`, height: `${d}px`, display: 'block' }); if (held.current) dab(e); return }
      const a = held.current
      if (!a) return
      const dx = e.clientX - a.x, dy = e.clientY - a.y
      if (Math.hypot(dx, dy) > 4) a.moved = true
      if (a.moved && cropped) { const h = c.clientHeight / fit.crop[1]; set({ centre: null, pan: [clamp(a.pan[0] - dx / h / Math.max(0.001, fit.free[0]), -1, 1), clamp(a.pan[1] + dy / h / Math.max(0.001, fit.free[1]), -1, 1)] }) }
    },
    onPointerUp: (e: PE) => { if (held.current && !held.current.moved && !tool && scene) set({ focus: depthAt(...spot(e)) }, true); held.current = null },
    onPointerCancel: () => { held.current = null }, onPointerLeave: () => { if (ring.current) ring.current.style.display = 'none' } }

  const film = async (then: (f: File) => Promise<void> | void) => {
    if (!scene) return
    setError(''); setTool(''); setPart(0); stop.current = new AbortController()
    try { const f = await bake(scene, s, mask.current, setPart, stop.current.signal); await then(f) } catch (e) { const x = e as { name?: string; code?: string; message: string }; if (x.name !== 'AbortError' && x.code !== 'declined') setError(x.code ? 'The video could not be saved. Try again.' : x.message) } finally { setPart(null); began.current = performance.now() }
  }
  const save = () => film(async (f) => { const d = await downloadsReady; if (!d) throw new Error('This view cannot save files. Open the page on claude.ai in a browser.'); await d.save({ filename: `${name || 'photo'}-motion.mp4`, data: f }) })
  const load = async (id: string) => { const n = ++turn.current; setBusy('Getting your photo…'); setError(''); setMine(id); try { const f = await fileOf(id); if (n !== turn.current) return; const go = open(f, f.name); setMine(id); await go } catch (e) { if (n === turn.current) { setBusy(''); setError((e as Error).message) } } }
  // The photo that is open in Photo is the one people come here to move, so it starts by itself.
  useEffect(() => { if (shown && !job && !scene && !busy && openPhoto && current) load(current) }, [shown])
  useEffect(() => { if (shown) nudge() })
  const wait = !!busy || part !== null, k = KNOBS.find((x) => x.key === knob)!, moves = useStrip(tab + s.move)
  const paintWith = (t: 'brush' | 'erase') => { const on = tool === t ? '' : t; setTool(on); setSizing(!!on); if (on && !s.wind) set({ wind: 40 }) }
  return (
    <main hidden={!shown} className="edit" data-roll={shots.length > 0} aria-label="Motion" onDragOver={(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(true) }} onDragLeave={(e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(false); take(e.dataTransfer.files) }}>
      <input ref={input} type="file" className="hidden" accept=".raf,.RAF,image/jpeg,image/png,image/webp" aria-label="Choose a photo to animate" onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      <Head spaces={spaces} left={<p className="name">{name}</p>}>
        {keysButton}<button className="btn-main ml-1.5" aria-label="Export MP4" disabled={!scene || wait} onClick={save}>Export</button>
      </Head>
      {shots.length > 0 && <Roll shots={shots} open={mine} opening="" onOpen={(id) => { if (!wait) load(id) }} onAdd={onAdd} />}
      <div className="stage">
        <div ref={box} className="relative grid size-full place-items-center overflow-hidden">
          <canvas ref={canvas} aria-label="The moving photo" className={`touch-none transition-opacity ${scene ? '' : 'hidden'} ${busy ? 'opacity-40' : ''} ${tool ? 'cursor-none' : cropped ? 'cursor-grab' : ''}`} {...hand} />
          <div ref={ring} className="pointer-events-none absolute hidden -translate-1/2 rounded-full border-2 border-white mix-blend-difference" />
          {!scene && busy && mine && <img src={shots.find((x) => x.id === mine)?.url} alt="" className="size-full animate-pulse object-contain opacity-60" />}
          {!scene && !busy && <div className="max-w-lg p-4 text-center"><h2 className="text-4xl font-medium tracking-tight sm:text-5xl">Make a photo move</h2><p className="mt-3 text-dim">The page works out how deep the scene is and walks a camera through it, for up to 3 seconds. The first photo takes longer, while the depth model loads (40 MB).</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2"><button className="btn-main !px-6 !py-3" onClick={() => input.current?.click()}>Open a photo</button></div></div>}
        </div>
        <div className="alerts">
          {error && <div><Notice bad>{error}</Notice></div>}
          {busy ? <div className="w-72"><Busy>{busy}</Busy></div> : part !== null ? <div className="w-72" role="status"><div className="mt-1 h-0.5 bg-line"><div className="h-full bg-powder" style={{ width: `${part * 100}%` }} /></div><p className="mt-2 flex justify-between"><span className="num text-dim">Filming, {Math.round(part * 100)}%</span><button className="link" onClick={() => stop.current?.abort()}>Stop</button></p></div>
            : tab === 'Camera' && why ? <p className="text-dim">{why}</p> : null}
          {scene && !scene.filled && <p className="text-dim">The model that paints the background could not run here, so the edges behind near things are softer.</p>}
        </div>
      </div>
      <section className="dock" aria-label="Movement">
        <div className="panel" role="tabpanel" aria-label={tab} inert={!scene}>
          {tab === 'Camera' && <div ref={moves} className="strip" role="radiogroup" aria-label="Camera">{MOVES.map(([m, n]) => <button key={m} role="radio" aria-checked={s.move === m} disabled={!scene} onClick={() => set({ move: m }, true)}><span className="pic"><Art draw={moveArt(m)} />{s.move === m && scene && <Mark />}</span><span className="cap">{n}</span></button>)}</div>}
          {tab === 'Movement' && <><Names list={KNOBS.map((x) => [x.key, x.label])} now={knob} moved={(x) => s[x as 'walk'] !== KNOBS.find((y) => y.key === x)!.reset} onPick={setKnob} /><Dial knob={k} value={s[knob as 'walk']} onChange={(v) => set({ [knob]: v }, knob === 'secs')} /></>}
          {tab === 'Wind' && <><div className="names">
            <button aria-pressed={!sizing} onClick={() => setSizing(false)}>Strength</button>{tool && <button aria-pressed={sizing} onClick={() => setSizing(true)}>Brush size</button>}<hr />
            <button aria-pressed={tool === 'brush'} title="Paint the part that should move, such as flowers, leaves, grass or fabric" onClick={() => paintWith('brush')}>Paint</button><button aria-pressed={tool === 'erase'} onClick={() => paintWith('erase')}>Erase</button>
            <button onClick={() => { const m = plants(scene!); if (!hasPlants(m)) return setError('No green leaves or grass found. Paint the part that should move.'); setError(''); mask.current = m; newMask(); if (!s.wind) set({ wind: 35 }) }}>Find plants</button><button onClick={() => { mask.current.fill(0); newMask() }}>Clear</button></div>
            {sizing && tool ? <Dial knob={BRUSH} value={brush} onChange={setBrush} /> : <Dial knob={WIND} value={s.wind} onChange={(wind) => set({ wind })} />}</>}
          {tab === 'Frame' && <div ref={moves} className="strip" role="radiogroup" aria-label="Frame">{SHAPES.map(([v, n]) => <button key={v} role="radio" aria-checked={String(s.shape) === v} onClick={() => set({ shape: v === 'original' ? v : Number(v), pan: [0, 0], centre: null, tight: 1 })}><span className="pic"><Art draw={frameArt(v === 'original' ? (scene ? scene.photo.width / scene.photo.height : 1.5) : Number(v))} />{String(s.shape) === v && <Mark />}</span><span className="cap">{n}</span></button>)}
            <div className="ml-4 grid flex-none content-center gap-2 self-start pt-2"><label className="flex items-center gap-2 font-medium"><input type="checkbox" className="accent-powder" checked={showDepth} onChange={(e) => setShowDepth(e.target.checked)} />Show the depth</label><p className="narrow w-52 text-dim">{cropped ? 'Drag the photo to choose the crop.' : 'Click the photo to choose what stays still.'} Depth by Depth Anything V2 Small, background by MI-GAN.</p></div></div>}
        </div>
        <Tabs label="Movement" tabs={TABS.map((t) => [t, t])} now={tab} onGo={(t) => { setTab(t); if (t !== 'Wind') setTool('') }}
          start={<button className="lit" disabled={!scene || wait} onClick={() => film((f) => onReel(new File([f], `${name || 'photo'} in motion.mp4`, { type: 'video/mp4' }), shot))}>{shot ? 'Use in the reel' : 'Add to the reel'}</button>}
          end={<button disabled={wait} onClick={() => input.current?.click()}>Open another</button>} />
      </section>
      {over && <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-black/60"><p className="rounded-full bg-powder px-8 py-4 text-2xl font-medium text-raven">Drop the photo to move it</p></div>}
    </main>
  )
}
