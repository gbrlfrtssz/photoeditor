import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import Adjust from '../Adjust'
import { Head, Icon, IconButton, Logo, Segments, Side, Tabs } from '../chrome'
import { neutral, same } from '../config'
import HarmonyBar from '../HarmonyBar'
import { CurveBar, Tune, type Tool } from '../Dock'
import { run } from '../engineClient'
import { plainGeo } from '../geo'
import { recipeLooks, Strip, type Look } from '../Looks'
import { save, saveCube } from '../open'
import { narrow, nudge } from '../pencil'
import { recipeConfig, RECIPES, SIMS, type Recipe } from '../recipeData'
import Recipes, { RecipePanel } from '../Recipes'
import Scope, { readPixels, usePixels, type Pixels } from '../Scope'
import { Compare, FIT, Frame, Tag, type View } from '../Stage'
import type { Mine } from '../store'
import { makers } from '../thumbs'
import { SaveSheet } from '../Tools'
import type { Config } from '../types'
import { Busy, Notice } from '../ui'
import { useHistory } from '../useHistory'
import { gradeVideo, type Made } from './export'
import { Grader } from './gpu'
import { isVideo } from './VideoStart'

const NONE = 'own', TOOLS: Tool[] = ['Looks', 'Light', 'Colour', 'Harmony', 'Curve', 'Finish'], VIEWS: View[] = ['compare', 'original', 'edited', 'side'], GEO = plainGeo(), SPOTS: never[] = []
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const slug = (t: string) => t.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
interface Clip { url: string; width: number; height: number; secs: number; still: string; blob: Blob }

/** Opens the file, and takes a frame from a little way in for the small pictures of the looks: the first one is often black. */
async function openVideo(v: HTMLVideoElement, url: string): Promise<Clip> {
  const bad = 'This video could not be opened. MP4 with H.264 works everywhere; HEVC from a phone or action camera depends on the browser and the computer.'
  const wait = (ok: string) => new Promise<void>((yes, no) => { const end = (f: () => void) => () => { clearTimeout(t); v.removeEventListener(ok, done); v.removeEventListener('error', fail); f() }, done = end(yes), fail = end(() => no(new Error(bad))), t = setTimeout(fail, 15000); v.addEventListener(ok, done); v.addEventListener('error', fail) })
  const ready = wait('loadeddata')
  v.src = url; v.load()
  await ready
  if (!v.videoWidth) throw new Error('This file has no picture this browser can show.')
  const secs = Number.isFinite(v.duration) ? v.duration : 0, to = async (t: number) => { const s = wait('seeked'); v.currentTime = t; await s }
  if (secs > 0.3) await to(Math.min(1.5, secs / 3))
  const k = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas')
  c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
  const blob = await new Promise<Blob>((yes, no) => c.toBlob((b) => (b ? yes(b) : no(new Error(bad))), 'image/jpeg', 0.92)), still = URL.createObjectURL(blob)
  if (secs > 0.3) await to(0)
  return { url, width: v.videoWidth, height: v.videoHeight, secs, still, blob }
}

/** Small pictures of the looks, made on the graphics card one after the other. */
function maker(still: Blob) {
  const kept = new Map<string, Promise<string>>(), canvas = new OffscreenCanvas(1, 1), pic = (async () => { const b = await createImageBitmap(still), g = new Grader(canvas); return { b, g } })()
  let line: Promise<unknown> = Promise.resolve(), over = false
  const make = (key: string, config: () => Config) => {
    const hit = kept.get(key)
    if (hit) return hit
    const made = line.then(async () => {
      const { b, g } = await pic
      if (over) throw new Error('gone')
      const k = 300 / Math.max(b.width, b.height), c = { ...config(), grain: 0 }
      await g.ready(c); g.draw(b, b.width, b.height, Math.round(b.width * k), Math.round(b.height * k), 0)
      return URL.createObjectURL(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.88 }))
    })
    line = made.catch(() => kept.delete(key)); kept.set(key, made)
    return made
  }
  const free = () => { over = true; pic.then(({ b, g }) => { b.close(); g.free() }, () => {}); kept.forEach((p) => p.then(URL.revokeObjectURL, () => {})) }
  return { make, free }
}

export default function Grade({ file, shown, spaces, keysButton, mine, onMine, grain, onGrain, onHome, onOpen, onBad }: { file: File; shown: boolean; spaces: ReactNode; keysButton: ReactNode; mine: Mine[]; onMine: (m: Mine[]) => void; grain: number; onGrain: (v: number) => void; onHome: () => void; onOpen: (f: File) => void; onBad: (t: string) => void }) {
  const [clip, setClip] = useState<Clip | null>(null), [edits, setEdits] = useState<Record<string, Config>>({}), [active, setActive] = useState(NONE)
  const [view, setView] = useState<View>('edited'), [peek, setPeek] = useState(false), [split, setSplit] = useState(0.5), [tool, setTool] = useState<Tool>('Looks'), [side, setSide] = useState(false), [glowing, setGlowing] = useState(false), [bare, setBare] = useState(false)
  const [playing, setPlaying] = useState(false), [quiet, setQuiet] = useState(false), [scope, setScope] = useState(false), [all, setAll] = useState(false), [focus, setFocus] = useState(false), [keeping, setKeeping] = useState(''), [exporting, setExporting] = useState(false), [over, setOver] = useState(false)
  const [toast, setToast] = useState<{ n: number; text: string } | null>(null), [error, setError] = useState(''), [now, setNow] = useState<Pixels | null>(null), [was, setWas] = useState<Pixels | null>(null)
  const say = (text: string) => setToast((t) => ({ n: (t?.n ?? 0) + 1, text }))
  const [blank] = useState(neutral), cfg = edits[active] ?? blank, untouched = same(cfg, blank), change = (c: Config) => setEdits((e) => ({ ...e, [active]: c }))
  const recipe = [...RECIPES, ...SIMS].find((r) => 'r:' + r.name === active) ?? null, own = mine.find((m) => m.id === active)

  // The main colour of a harmony comes from one frame, so it is the same through the whole clip.
  const steady = usePixels(clip && tool === 'Harmony' ? clip.still : '')

  // ---------- the picture ----------
  const video = useRef<HTMLVideoElement>(null), canvas = useRef<HTMLCanvasElement>(null), plain = useRef<HTMLCanvasElement>(null), bar = useRef<HTMLInputElement>(null), stamp = useRef<HTMLSpanElement>(null), card = useRef<Grader | null>(null)
  const seen: View = peek && view !== 'side' ? 'original' : view, live = useRef({ seen, split, long: 1920, shown, scope }), late = useRef({ last: 0, seen: 0, lost: 0 }), sampled = useRef(0), spare = useRef<HTMLCanvasElement[]>([])
  Object.assign(live.current, { seen, split, shown, scope })
  const paint = useCallback(() => {
    const v = video.current, g = card.current, L = live.current
    if (!v || !g || v.readyState < 2 || !v.videoWidth) return
    const k = Math.min(1, L.long / Math.max(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k)
    try { g.draw(v, v.videoWidth, v.videoHeight, w, h, v.currentTime, L.seen === 'original' ? 1 : L.seen === 'compare' ? L.split : 0) } catch (e) { return setError((e as Error).message) }
    const p = plain.current
    if (L.seen === 'side' && p) { if (p.width !== w || p.height !== h) { p.width = w; p.height = h } p.getContext('2d', { alpha: false })!.drawImage(v, 0, 0, w, h) }
    if (bar.current && document.activeElement !== bar.current || !v.paused) { const b = bar.current; if (b) { b.value = String(v.currentTime); b.style.setProperty('--track', fill(v.currentTime / (v.duration || 1))) } }
    if (stamp.current) stamp.current.textContent = clock(v.currentTime)
    if (L.scope && performance.now() - sampled.current > 180) {
      sampled.current = performance.now()
      const s = spare.current; s[0] ??= document.createElement('canvas'); s[1] ??= document.createElement('canvas')
      if (L.seen === 'edited' || L.seen === 'side') setNow(readPixels(canvas.current!, w, h, s[0]))
      setWas(readPixels(v, w, h, s[1]))
    }
  }, [])
  useEffect(() => {
    const v = video.current!, url = URL.createObjectURL(file)
    let gone = false, small: ReturnType<typeof maker> | null = null, still = ''
    live.current.long = narrow() ? 1280 : 1920
    ;(async () => {
      try {
        const g = (card.current ??= new Grader(canvas.current!)); g.onTable = paint
        const c = await openVideo(v, url)
        if (gone) return URL.revokeObjectURL(c.still)
        still = c.still; small = maker(c.blob); makers.set(still, small.make)
        setClip(c); paint()
      } catch (e) { if (!gone) onBad((e as Error).message) }
    })()
    return () => { gone = true; v.pause(); setClip(null); URL.revokeObjectURL(url); if (still) { makers.delete(still); URL.revokeObjectURL(still) } small?.free() }
  }, [file])
  // Every new frame of the video is drawn once. If this computer cannot keep up, the preview gets smaller, and never the export.
  useEffect(() => {
    const v = video.current!
    let id = 0, on = true
    const each = (_: number, m?: VideoFrameCallbackMetadata) => {
      if (!on) return
      paint()
      const L = late.current
      if (m && !v.paused) { if (L.last && m.presentedFrames > L.last) { L.seen++; L.lost += Math.min(4, m.presentedFrames - L.last - 1) } L.last = m.presentedFrames; if (L.seen >= 45) { if (L.lost > L.seen * 0.3 && live.current.long > 640) live.current.long = Math.max(640, Math.round(live.current.long * 0.75)); L.seen = L.lost = 0 } } else L.last = 0
      next()
    }
    const has = typeof v.requestVideoFrameCallback === 'function', next = () => { id = has ? v.requestVideoFrameCallback(each) : requestAnimationFrame((t) => (v.paused ? next() : each(t))) }
    next()
    v.addEventListener('seeked', paint)
    return () => { on = false; v.removeEventListener('seeked', paint); if (has) v.cancelVideoFrameCallback(id); else cancelAnimationFrame(id) }
  }, [paint])
  const drawn = useMemo(() => (bare ? { ...cfg, glow: { ...cfg.glow, on: false } } : cfg), [cfg, bare])
  useEffect(() => { card.current?.set(drawn); const f = requestAnimationFrame(paint); return () => cancelAnimationFrame(f) }, [drawn, seen, split, scope, clip])
  useEffect(() => { if (!shown || exporting) video.current?.pause() }, [shown, exporting])
  useEffect(() => { if (shown) nudge() })
  const toggle = () => { const v = video.current!; if (v.paused) v.play().catch(() => {}); else v.pause() }
  const seek = (t: number) => { const v = video.current!; v.currentTime = Math.min(Math.max(0, t), Math.max(0, (v.duration || 0) - 0.02)) }

  // ---------- looks, undo, keys ----------
  const history = useHistory(clip?.still ?? '', { edits, active, geo: GEO, spots: SPOTS }, (s) => { setEdits(s.edits); setActive(s.active) })
  const undo = () => history.undo() && say('Undone'), redo = () => history.redo() && say('Redone'), bins = usePixels(clip?.still ?? '')?.bins
  const first = edits[NONE], looks = useMemo<Look[]>(() => (clip ? [
    { id: NONE, name: !first || same(first, blank) ? 'Original' : 'My own edit', group: 'Start', src: !first || same(first, blank) ? clip.still : undefined, thumbKey: 'own' + JSON.stringify(first), config: () => first },
    ...mine.map((m) => ({ id: m.id, name: m.name, group: 'My looks', config: () => m.config })), ...recipeLooks(null)] : []), [clip, mine, first])
  const put = (id: string, c?: Config) => { if (c) setEdits((e) => ({ ...e, [id]: c })); setActive(id); if (view === 'original') setView('edited') }
  const applyRecipe = (r: Recipe) => { put('r:' + r.name, recipeConfig(r, null, grain)); say(r.name) }
  const pick = (l: Look, strip?: boolean) => {
    if (strip && l.id === active && l.id !== NONE) return setSide(!side)
    if (l.recipe) return applyRecipe(l.recipe)
    put(l.id, l.id === NONE ? undefined : { ...structuredClone(l.config!()), masks: [] }); say(l.name)
  }
  const tune = () => { setTool('Light'); setSide(true) }
  const keepLook = (name: string) => { const id = 'm:' + crypto.randomUUID(); onMine([{ id, name, config: structuredClone(cfg) }, ...mine]); put(id, structuredClone(cfg)); setKeeping(''); setTool('Looks'); say('Look saved') }
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    const t = e.target as HTMLElement, k = e.key.toLowerCase(), used = () => e.preventDefault()
    if (!shown || !clip || document.querySelector('dialog[open]') || t.closest?.('input:not([type=range]):not([type=checkbox]),textarea,select')) return
    if (e.key === 'Escape') { if (exporting) setExporting(false); else if (all) setAll(false); else if (focus) setFocus(false); else setSide(false); return }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) { if (k === 'z') { used(); if (e.shiftKey) redo(); else undo() } else if (k === 'y') { used(); redo() } return }
    if (e.altKey || all) return
    if (k === ' ' && !t.closest?.('button')) { used(); toggle() }
    else if (k === 'b' && !e.repeat) setPeek(true)
    else if (k === ']') setSide(!side)
    else if (k === 'f') setFocus(!focus)
    else if ('1234'.includes(k)) setView(VIEWS[Number(k) - 1])
    else if (k === 'j' || k === 'k') { const l = looks[looks.findIndex((x) => x.id === active) + (k === 'j' ? -1 : 1)]; if (l) pick(l) }
    else if ((k === 'arrowleft' || k === 'arrowright') && !t.closest?.('input,[role=slider]')) { used(); seek(video.current!.currentTime + (k === 'arrowleft' ? -1 : 1)) }
    else if (k === ',' || k === '.') { video.current!.pause(); seek(video.current!.currentTime + (k === ',' ? -1 : 1) / 30) }
  }
  useEffect(() => {
    const down = (e: KeyboardEvent) => keys.current(e), up = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'b') setPeek(false) }, off = () => setPeek(false)
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', off)
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', off) }
  }, [])

  const ratio = clip ? clip.width / clip.height : 1.5, about = tool === 'Looks' && own ? 'mine' : tool === 'Looks' && recipe ? 'recipe' : 'adjust', more = { mine: 'Look details', recipe: 'Film details', adjust: 'All controls' }[about]
  const compare = () => setView(view === 'compare' ? 'edited' : 'compare'), sided = seen === 'side', tall = ratio > 1.15
  return (
    <div hidden={!shown} className="edit" data-roll="false" data-side={side && !focus} data-focus={focus} role="region" aria-label="Edit a video" onClick={(e) => { if (e.detail) (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('button')?.blur() /* so that Space plays the video and does not press the button again */ }} onDragOver={(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(true) }} onDragLeave={(e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(false); const f = [...e.dataTransfer.files].find(isVideo); if (f) onOpen(f); else say('Use an MP4, MOV or WebM video') }}>
      <Head spaces={spaces} left={<>
        <button aria-label="Start of Video" title="Start of Video" className="icon-btn" onClick={onHome}><Logo /></button>
        <IconButton icon="undo" label="Undo" keys="Ctrl Z" disabled={!history.canUndo} onClick={undo} /><IconButton icon="redo" label="Redo" keys="Ctrl Shift Z" className="wide" disabled={!history.canRedo} onClick={redo} />
        <p className="name" title={file.name}>{file.name}</p></>}>
        <IconButton icon="split" label="Before and after" keys="1" className="wide" aria-pressed={view === 'compare'} onClick={compare} />
        <IconButton icon="side" label="Side by side" keys="4" className="wide" aria-pressed={view === 'side'} onClick={() => setView(view === 'side' ? 'edited' : 'side')} />
        <button className="icon-btn" aria-label="Hold to see the original" title="Hold to see the original (B)" aria-pressed={peek} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setPeek(true) }} onPointerUp={() => setPeek(false)} onPointerCancel={() => setPeek(false)} onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') setPeek(true) }} onKeyUp={() => setPeek(false)} onBlur={() => setPeek(false)}><Icon name="eye" /></button>
        <IconButton icon="scope" label="Scopes" className="wide" aria-pressed={scope} onClick={() => setScope(!scope)} />
        <IconButton icon="focus" label="Only the video" keys="F" className="wide" onClick={() => setFocus(true)} />
        {keysButton}
        <div className="ml-1.5"><button className="btn-main" disabled={!clip} aria-expanded={exporting} onClick={() => setExporting(!exporting)}>Export</button>
          {exporting && clip && <ExportCard file={file} clip={clip} config={cfg} name={own?.name ?? recipe?.name ?? ''} onClose={() => setExporting(false)} />}</div>
      </Head>
      <main className="stage gradestage">
        <video ref={video} className="pointer-events-none absolute size-px opacity-0" playsInline loop preload="auto" muted={quiet} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
        <div className={`relative min-h-0 ${sided ? `grid gap-3 ${tall ? 'grid-rows-2 min-[75rem]:grid-cols-2 min-[75rem]:grid-rows-1' : 'grid-cols-2'}` : ''}`}>
          {sided && <Frame label="Original" ratio={ratio} zoom={FIT}><canvas ref={plain} className="size-full" /></Frame>}
          <Frame label="Edited" ratio={ratio} zoom={FIT} tags={seen === 'compare' ? <><Tag>Before</Tag><Tag right>After</Tag></> : seen === 'edited' ? <></> : <Tag>{seen === 'original' ? 'Original' : 'Edited'}</Tag>}>
            <canvas ref={canvas} className="size-full" aria-label="Preview of the video" onClick={() => seen !== 'compare' && toggle()} />
            {seen === 'compare' && <Compare at={split} zoom={FIT} onMove={setSplit}><></></Compare>}</Frame>
          {toast && <p key={toast.n} role="status" className="toast pointer-events-none absolute top-5 left-1/2 z-20 max-w-[94%] -translate-x-1/2 truncate rounded-full bg-[#131313]/90 px-4 py-2 font-medium whitespace-nowrap text-white">{toast.text}</p>}
        </div>
        <div className="playbar">
          <button className="icon-btn" aria-label={playing ? 'Pause' : 'Play'} title={`${playing ? 'Pause' : 'Play'} (Space)`} disabled={!clip} onClick={toggle}><Icon name={playing ? 'pause' : 'play'} /></button>
          <span ref={stamp} className="num">0:00</span>
          <input ref={bar} type="range" className="range" aria-label="Position in the video" min={0} max={clip?.secs || 1} step={0.01} defaultValue={0} disabled={!clip} onChange={(e) => { seek(Number(e.target.value)); e.target.style.setProperty('--track', fill(Number(e.target.value) / (clip?.secs || 1))) }} onPointerUp={(e) => e.currentTarget.blur()} />
          <span className="num text-dim">{clock(clip?.secs ?? 0)}</span>
          <IconButton icon={quiet ? 'mute' : 'sound'} label={quiet ? 'Turn the sound on' : 'Turn the sound off'} onClick={() => setQuiet(!quiet)} />
          {narrow() && <><IconButton icon="split" label="Before and after" aria-pressed={view === 'compare'} onClick={compare} /><IconButton icon="scope" label="Scopes" aria-pressed={scope} onClick={() => setScope(!scope)} /></>}
          {focus && <IconButton icon="exit" label="Back to the tools" keys="F" onClick={() => setFocus(false)} />}
        </div>
        <div className="alerts">{!clip && <Busy>Opening your video…</Busy>}{error && <div><Notice bad>{error}</Notice></div>}{over && <p>Let go to open this video</p>}</div>
        {scope && <div className="scopes"><Scope now={untouched ? was : now} was={was} /></div>}
      </main>
      <section className="dock" aria-label="Tools">
        <div className={`panel ${tool === 'Colour' ? 'tall' : tool === 'Harmony' || (tool === 'Finish' && glowing) ? 'taller' : ''}`} role="tabpanel" aria-label={tool}>
          {tool === 'Looks' && clip && <Strip photo={{ url: clip.still }} looks={looks} active={active} onPick={(l) => pick(l, true)} onAll={() => setAll(true)} onKeep={untouched || (own && same(cfg, { ...own.config, masks: [] })) ? undefined : () => { paint(); setKeeping(canvas.current!.toDataURL('image/jpeg', 0.85)) }} />}
          {(tool === 'Light' || tool === 'Colour' || tool === 'Finish') && <Tune tool={tool} glowing={glowing} onGlow={setGlowing} config={cfg} onChange={change} />}
          {tool === 'Harmony' && <HarmonyBar config={cfg} was={steady} onChange={change} />}
          {tool === 'Curve' && <CurveBar config={cfg} bins={bins} onChange={change} />}
        </div>
        <Tabs label="Tools" tabs={TOOLS.map((t) => [t, t])} now={tool} onGo={setTool} start={<button disabled={untouched} onClick={() => { change(neutral()); say('Back to the original') }}>Reset all</button>} end={<button aria-expanded={side} onClick={() => setSide(!side)}>{more}</button>} />
      </section>
      <Side label="Details" on={side && !!clip} onClose={() => setSide(false)}>
        {!clip ? null : about === 'mine' ? <section><h3>{own!.name}</h3><p className="mb-4 text-dim">Your own look. It works on photos and videos.</p><div className="flex gap-2"><button className="btn" onClick={tune}>Adjust</button><button className="btn" onClick={() => { onMine(mine.filter((x) => x.id !== own!.id)); setSide(false); setActive(NONE) }}>Delete look</button></div></section>
          : about === 'recipe' ? <RecipePanel recipe={recipe!} shotOn={null} grain={grain} onGrain={(v) => { onGrain(v); change({ ...cfg, grain: recipeConfig(recipe!, null, v).grain }) }} onAdjust={tune} />
          : <Adjust glow={{ photo: clip.still, bare, onBare: setBare, comparing: view === 'compare', onCompare: compare }} config={cfg} bins={bins} onChange={change} clear={untouched} onClear={() => change(neutral())} proposalName="recipe" onProposal={recipe ? () => change(recipeConfig(recipe, null, grain)) : undefined} atProposal={!!recipe && same(cfg, recipeConfig(recipe, null, grain))} />}
      </Side>
      {all && clip && <Recipes thing="video" photo={clip.still} film={null} active={active} onPick={applyRecipe} onShow={() => setAll(false)} />}
      {keeping && <SaveSheet src={keeping} start={recipe ? `My ${recipe.name}` : ''} note="Keeps light, colour, curves, grain and glow. You find it in Photo too." onSave={keepLook} onClose={() => setKeeping('')} />}
    </div>
  )
}
const fill = (p: number) => `linear-gradient(90deg, var(--color-ink) ${p * 100}%, #5a5a5a ${p * 100}%)`

function ExportCard({ file, clip, config, name, onClose }: { file: File; clip: Clip; config: Config; name: string; onClose: () => void }) {
  const [kind, setKind] = useState<'mp4' | 'cube'>('mp4'), [part, setPart] = useState<number | null>(null), [made, setMade] = useState<Made | null>(null), [bad, setBad] = useState(''), [note, setNote] = useState(''), stop = useRef<AbortController | null>(null), began = useRef(0)
  const edit = JSON.stringify(config), title = `${slug(file.name.replace(/\.[^.]+$/, '')) || 'video'}_${slug(name).toLowerCase().slice(0, 40) || 'edited'}`
  useEffect(() => () => stop.current?.abort(), [])
  useEffect(() => { setMade(null); setNote('') }, [edit])
  useEffect(() => { if (part !== null) return; const away = (e: Event) => { if (!(e.target as HTMLElement).closest?.('[data-grade-export]')) onClose() }; const t = setTimeout(() => addEventListener('pointerdown', away)); return () => { clearTimeout(t); removeEventListener('pointerdown', away) } }, [part, onClose])
  const attempt = async (f: () => Promise<void>) => { setBad(''); try { await f() } catch (e) { const code = (e as { code?: string }).code; if (code !== 'declined' && (e as Error).name !== 'AbortError') setBad(code ? 'The file could not be saved. Try again.' : (e as Error).message) } }
  const keep = (m: Made) => attempt(async () => { setNote((await save([{ name: `${title}.mp4`, data: m.blob }])) === 'saved' ? `Saved ${title}.mp4.` : '') })
  const go = () => attempt(async () => {
    setNote(''); setPart(0); stop.current = new AbortController(); began.current = performance.now()
    let m: Made
    try { m = await gradeVideo(file, config, setPart, stop.current.signal) } finally { setPart(null) }
    setMade(m); await keep(m)
  })
  const left = part && part > 0.04 ? ((performance.now() - began.current) / 1000 / part) * (1 - part) : 0
  return (
    <div className="pop rise" role="group" aria-label="Export the video" data-grade-export>
      <div className="mb-3 flex items-start justify-between"><Segments label="File" value={kind} options={[['mp4', 'MP4 video'], ['cube', 'LUT for DaVinci']]} onChange={(k) => { if (part === null) { setKind(k); setNote(''); setBad('') } }} /><IconButton icon="close" label="Close export" onClick={onClose} /></div>
      {kind === 'cube' ? <><p className="text-dim">Your light and colour as a .cube file, for other footage. Glow, grain, vignette and detail are not part of a LUT.</p><button className="btn-main mt-4 w-full" onClick={() => attempt(async () => { await saveCube(`${title}.cube`, await run<string>('cube', { config, name: name || 'My edit' })); setNote('Saved. In DaVinci, add it under Project settings, Colour management.') })}>Save the LUT</button></>
        : <><p className="num">{clip.width} × {clip.height}, {clock(clip.secs)}<span className="block text-dim">Same size, shape and frame rate as your file, with its sound.</span></p>
          {part !== null ? <div className="mt-4" role="status"><div className="h-1 bg-line"><div className="h-full bg-powder" style={{ width: `${part * 100}%` }} /></div><div className="mt-2 flex justify-between gap-3"><span className="num text-dim">{Math.round(part * 100)}%{left > 2 ? `, about ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.ceil(left)} s`} left` : ''}. Keep this tab open.</span><button className="link" onClick={() => stop.current?.abort()}>Stop</button></div></div>
            : made ? <button className="btn-main mt-4 w-full" onClick={() => keep(made)}>Save the video ({Math.max(1, Math.round(made.blob.size / 1e6))} MB)</button> : <button className="btn-main mt-4 w-full" onClick={go}>Make the video</button>}
          {made?.notes.map((n) => <p key={n} className="mt-2">{n}</p>)}</>}
      {note && <p role="status" className="mt-2">{note}</p>}
      {bad && <div className="mt-3"><Notice bad>{bad}</Notice></div>}
    </div>
  )
}
