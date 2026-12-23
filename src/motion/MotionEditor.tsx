import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent as PE } from 'react'
import { Slider } from '../Adjust'
import { Segments } from '../chrome'
import { downloadsReady, sampleReady } from '../claude'
import { Busy, Notice, Section } from '../ui'
import { clamp, Stage } from './engine'
import { bake, cameraAt, fitOf, hasPlants, MOVES, open3d, paint, plants, START, suggest, type Job, type Scene, type Settings } from './session'

const SHAPES: [string, string][] = [['original', 'Original'], ['0.8', '4:5'], ['0.5625', '9:16'], ['1', '1:1']]
/** One photo, filmed. The photo stays open while other workspaces are in use. */
export default function MotionEditor({ shown, job, openPhoto, onReel }: { shown: boolean; job: Job | null; openPhoto: (() => Promise<File>) | null; onReel: (f: File, shot?: string) => void }) {
  const [scene, setScene] = useState<Scene | null>(null), [s, setS] = useState<Settings>(START), [name, setName] = useState(''), [shot, setShot] = useState<string>()
  const [busy, setBusy] = useState(''), [part, setPart] = useState<number | null>(null), [error, setError] = useState(''), [why, setWhy] = useState(''), [over, setOver] = useState(false)
  const [tool, setTool] = useState<'' | 'brush' | 'erase'>(''), [brush, setBrush] = useState(12), [showDepth, setShowDepth] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), ring = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), stage = useRef<Stage | null>(null), mask = useRef<Float32Array>(new Float32Array(1)), began = useRef(0), touched = useRef(false), turn = useRef(0), stop = useRef<AbortController | null>(null)
  const fit = scene && fitOf(scene, s), live = useRef({ scene, s, fit, tool, showDepth, part }); live.current = { scene, s, fit, tool, showDepth, part }
  const set = (o: Partial<Settings>, again = false) => { touched.current = true; setS((x) => ({ ...x, ...o })); if (again) began.current = performance.now() }
  const now = () => Math.min(live.current.s.secs, ((performance.now() - began.current) / 1000) % (live.current.s.secs + 0.6))

  const open = useCallback(async (file: Blob, title: string, o: Partial<Settings> = {}, forShot?: string) => {
    const id = ++turn.current
    setError(''); setWhy(''); setBusy('Opening the photo…'); setTool('')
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
        const h = Math.min((b.clientWidth - 24) / fit.aspect, b.clientHeight - 24), w = h * fit.aspect, W = Math.max(2, Math.round(Math.min(1920, w * Math.min(2, devicePixelRatio || 1)))), H = Math.max(2, Math.round(W / fit.aspect))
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
  const mine = async () => { if (openPhoto) { setBusy('Getting your photo…'); try { const f = await openPhoto(); open(f, f.name) } catch (e) { setBusy(''); setError((e as Error).message) } } }
  const wait = !!busy || part !== null
  return (
    <main hidden={!shown} className={shown ? 'relative flex min-h-0 flex-1 flex-col max-lg:overflow-y-auto' : ''} onDragOver={(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(true) }} onDragLeave={(e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(false); take(e.dataTransfer.files) }}>
      <input ref={input} type="file" className="hidden" accept=".raf,.RAF,image/jpeg,image/png,image/webp" aria-label="Choose a photo to animate" onChange={(e) => { take(e.target.files); e.target.value = '' }} />
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-line bg-raven px-3">
        <h1 className="font-semibold">Motion</h1><p className="min-w-0 flex-1 truncate text-dim">{name}</p>
        <button className="btn" disabled={!scene || wait} onClick={save}>Export MP4</button>
        <button className="btn-main" disabled={!scene || wait} onClick={() => film((f) => onReel(new File([f], `${name || 'photo'} in motion.mp4`, { type: 'video/mp4' }), shot))}>{shot ? 'Use in the reel' : 'Add to the reel'}</button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col max-lg:flex-none lg:grid lg:grid-cols-[minmax(0,1fr)_364px]">
        <div ref={box} className="relative grid min-h-0 place-items-center overflow-hidden bg-stage max-lg:h-[min(60vh,520px)]">
          <canvas ref={canvas} aria-label="The moving photo" className={`touch-none ${scene ? '' : 'hidden'} ${tool ? 'cursor-none' : cropped ? 'cursor-grab' : ''}`} {...hand} />
          <div ref={ring} className="pointer-events-none absolute hidden -translate-1/2 rounded-full border-2 border-white mix-blend-difference" />
          {!scene && !busy && <div className="max-w-md p-6 text-center"><h2 className="text-xl font-semibold">Make a photo move</h2><p className="mt-1 text-dim">The page works out how deep the scene is and walks a camera through it, for up to 3 seconds. The first photo takes longer, while the depth model loads (40 MB).</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">{openPhoto && <button className="btn-main" onClick={mine}>Use the photo from the Photo tab</button>}<button className={openPhoto ? 'btn' : 'btn-main'} onClick={() => input.current?.click()}>Open a photo</button></div>{error && <div className="mt-4 text-left"><Notice bad>{error}</Notice></div>}</div>}
          {(busy || part !== null) && <div className="absolute inset-x-0 bottom-0 bg-raven/90 px-4 py-3">{part === null ? <Busy>{busy}</Busy> : <div role="status"><div className="h-1 bg-line"><div className="h-full bg-powder" style={{ width: `${part * 100}%` }} /></div><p className="mt-2 flex justify-between"><span className="num text-dim">Filming, {Math.round(part * 100)}%</span><button className="link" onClick={() => stop.current?.abort()}>Stop</button></p></div>}</div>}
        </div>
        <aside className="min-h-0 overflow-y-auto border-line bg-panel p-4 max-lg:border-t lg:border-l" aria-label="Movement">
          {scene && error && <div className="mb-4"><Notice bad>{error}</Notice></div>}
          <Section title="Camera">
            <div role="radiogroup" aria-label="Camera" className="grid grid-cols-3 gap-1.5">{MOVES.map(([k, n, d]) => <button key={k} role="radio" aria-checked={s.move === k} disabled={!scene} onClick={() => set({ move: k }, true)} className={`grid justify-items-center gap-1 rounded-[5px] border px-1 py-2.5 leading-tight disabled:opacity-45 ${s.move === k ? 'border-powder bg-raised text-powder' : 'border-transparent bg-raised hover:bg-[#383838]'}`}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>{n}</button>)}</div>
            {scene && !scene.filled && <p className="mt-2 text-dim">The model that paints the background could not run here, so the edges behind near things are softer.</p>}
            {why && <p className="mt-2 text-dim">{why}</p>}
            <div className="mt-3">
              <Slider label="Distance" value={s.distance} min={0} max={100} reset={50} onChange={(distance) => set({ distance })} />
              <Slider label="Length, s" value={s.secs} min={1} max={3} step={0.5} reset={3} onChange={(secs) => set({ secs }, true)} />
              <Slider label="Walking sway" value={s.walk} min={0} max={100} reset={30} onChange={(walk) => set({ walk })} />
              <Slider label="Depth" value={s.relief} min={0} max={100} reset={100} onChange={(relief) => set({ relief })} />
            </div>
            <p className="mt-1 text-dim">Click the photo to choose what stays still.</p>
          </Section>
          <Section title="Wind">
            <Slider label="Strength" value={s.wind} min={0} max={100} reset={0} onChange={(wind) => set({ wind })} />
            <div className="mt-2 flex flex-wrap gap-2">{(['brush', 'erase'] as const).map((t) => <button key={t} aria-pressed={tool === t} disabled={!scene} className={tool === t ? 'btn-main' : 'btn'} onClick={() => { const on = tool === t ? '' : t; setTool(on); if (on && !s.wind) set({ wind: 40 }) }}>{t === 'brush' ? 'Paint' : 'Erase'}</button>)}
              <button className="btn" disabled={!scene} onClick={() => { const m = plants(scene!); if (!hasPlants(m)) return setError('No green leaves or grass found. Paint the part that should move.'); setError(''); mask.current = m; newMask(); if (!s.wind) set({ wind: 35 }) }}>Find plants</button>
              <button className="btn" disabled={!scene} onClick={() => { mask.current.fill(0); newMask() }}>Clear</button></div>
            {tool && <div className="mt-2"><Slider label="Brush" value={brush} min={3} max={40} reset={12} onChange={setBrush} /></div>}
            <p className="mt-2 text-dim">Only the painted part moves. Use it on flowers, leaves, grass or fabric.</p>
          </Section>
          <Section title="Frame">
            <Segments label="Frame" value={String(s.shape)} options={SHAPES} onChange={(v) => set({ shape: v === 'original' ? v : Number(v), pan: [0, 0], centre: null, tight: 1 })} className="-ml-2" />
            {cropped && <p className="mt-2 text-dim">Drag the photo to choose the crop.</p>}
            <label className="mt-3 flex items-center gap-2"><input type="checkbox" className="accent-powder" checked={showDepth} onChange={(e) => setShowDepth(e.target.checked)} />Show the depth</label>
          </Section>
          <Section title="Photo"><div className="flex flex-wrap gap-2">{openPhoto && <button className="btn" disabled={wait} onClick={mine}>Use the Photo tab again</button>}<button className="btn" disabled={wait} onClick={() => input.current?.click()}>Open another</button></div><p className="mt-3 text-dim">Depth by Depth Anything V2 Small, background by MI-GAN.</p></Section>
        </aside>
      </div>
      {over && <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-black/60"><p className="rounded-lg border border-powder bg-panel px-6 py-4 text-lg font-semibold">Drop the photo to animate it</p></div>}
    </main>
  )
}
