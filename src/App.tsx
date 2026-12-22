import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import Adjust from './Adjust'
import { neutral, same } from './config'
import { AnalysisPanel, ReferencePanel } from './Panels'
import Recipes, { RecipePanel } from './Recipes'
import { filmName, recipeConfig, RECIPES, SIMS, type Recipe } from './recipeData'
import RawSwitch, { useRaw } from './RawSwitch'
import References from './References'
import { analyse as askAnalysis, downloadsReady, extras, readStyle } from './claude'
import { run } from './engineClient'
import { isRaf, rafJpeg, readExif, withExif } from './exif'
import { MaskLayer, MaskPanel, type Brush } from './Masks'
import Stage, { useEdited, type View } from './Stage'
import { Busy, Notice } from './ui'
import type { Analysis, Config, Direction, Mask, Measured, Photo, Reading, Reference, Report } from './types'

type Tab = 'analysis' | 'reference' | 'adjust' | 'masks'
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const NONE = 'own'
const VIEWS: [View, string][] = [['compare', 'Before / After'], ['original', 'Original'], ['edited', 'Edited'], ['side', 'Side by side']]

export default function App() {
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [uploading, setUploading] = useState(false)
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
  const [brush, setBrush] = useState<Brush>({ on: false, size: 0.06, feather: 60, erase: false })
  const raw = useRaw(setPhoto, setEdits)
  const input = useRef<HTMLInputElement>(null)
  const current = useRef<string | null>(null)

  const config = edits[active] ?? neutral()
  const [blank] = useState(neutral)
  const cfg = edits[active] ?? blank
  const untouched = same(cfg, blank)
  const proposal = directions.find((d) => d.reference_id === active)
  const reference = refs.find((r) => r.id === refId) ?? null
  const recipe = [...RECIPES, ...SIMS].find((r) => 'r:' + r.name === active) ?? null
  const { edited, original, error: renderError } = useEdited(photo, cfg, untouched)

  /** Runs a task with busy and error state. Results for a photo that was since replaced are dropped. */
  const task = useCallback(async <T,>(key: string, id: string, work: () => Promise<T>, done: (v: T) => void) => {
    setBusy((b) => ({ ...b, [key]: true }))
    setErrors((e) => ({ ...e, [key]: '' }))
    try {
      const v = await work()
      if (current.current === id) done(v)
    } catch (e) {
      if (current.current === id) setErrors((x) => ({ ...x, [key]: (e as Error).message }))
    } finally {
      if (current.current === id) setBusy((b) => ({ ...b, [key]: false }))
    }
  }, [])

  const clearWork = () => { refs.forEach((r) => URL.revokeObjectURL(r.url)); setAnalysis(null); setRefs([]); setDirections([]); setRefId(null); setActive(NONE); setEdits({}); setMain('photo'); setTab('analysis'); setBusy({}); setErrors({}); setExporting(false); setMaskId(null) }
  const analyse = (p: Photo) => task('analysis', p.id, () => askAnalysis(p.blob, p.measured), setAnalysis)

  async function load(file?: File | null) {
    if (!file || uploading) return
    const raf = isRaf(file)
    if (!raf && !TYPES.includes(file.type)) return setErrors((e) => ({ ...e, upload: 'Use a RAF, JPG, PNG or WebP file.' }))
    setUploading(true)
    setErrors((e) => ({ ...e, upload: '' }))
    try {
      const pic = raf ? await rafJpeg(file) : file
      raw.cancel()
      const [exif, r] = await Promise.all([readExif(pic), run<{ width: number; height: number; measured: Measured; blob: Blob }>('load', { file: pic })])
      if (photo) URL.revokeObjectURL(photo.url)
      const p: Photo = { id: crypto.randomUUID(), name: file.name || 'photo.png', format: raf ? 'RAF' : file.type.split('/')[1].toUpperCase(), raf, bytes: file.size, exif: exif.info, segment: exif.segment, film: exif.film, ...r, url: URL.createObjectURL(r.blob) }
      clearWork()
      current.current = p.id
      setPhoto(p)
      if (raf) raw.start(file, pic, p); else raw.stop()
      analyse(p)
    } catch (e) { setErrors((x) => ({ ...x, upload: (e as Error).message })) } finally { setUploading(false) }
  }
  function removePhoto() {
    if (photo) URL.revokeObjectURL(photo.url)
    current.current = null
    raw.stop()
    setPhoto(null)
    clearWork()
  }
  async function addRefs(files: File[]) {
    if (!photo) return
    const good = files.filter((f) => TYPES.includes(f.type)).slice(0, Math.max(0, 6 - refs.length)), at = photo.id
    setMain('references')
    if (!good.length) return setErrors((e) => ({ ...e, refs: refs.length >= 6 ? 'You can keep six references at a time. Remove one first.' : 'That was not a picture this page can open. Copy the image itself (not its link), or save it and drop the file here.' }))
    setErrors((e) => ({ ...e, refs: '' }))
    const added: Reference[] = []
    for (const f of good) {
      try {
        const id = crypto.randomUUID(), r = await run<{ width: number; height: number; measured: Measured; blob: Blob }>('reference', { file: f, id })
        if (current.current !== at) return
        const ref: Reference = { id, name: f.name, ...r, url: URL.createObjectURL(r.blob) }
        added.push(ref)
        setRefs((x) => [...x, ref])
        setRefId(id); setTab('reference')
      } catch (e) { setErrors((x) => ({ ...x, refs: (e as Error).message })) }
    }
    if (added.length === 1 && !creating) create(added) // one photo: start editing straight away
  }
  function dropRef(id: string) {
    run('forget', { id })
    setRefs((x) => x.filter((r) => r.id !== id)); setDirections((x) => x.filter((d) => d.reference_id !== id))
    if (refId === id) setRefId(null)
    if (active === id) setActive(NONE)
  }
  async function create(list: Reference[]) {
    if (!photo) return
    let first = true
    for (const r of list) {
      if (first) { setRefId(r.id); setTab('reference'); setActive((a) => (a.startsWith('r:') ? NONE : a)) }
      await task(`dir-${r.id}`, photo.id, async () => {
        let reading: Reading | null = null, ai_error = ''
        try { reading = await readStyle(photo.blob, r.blob, photo.measured, r.measured) } catch (e) { ai_error = (e as Error).message }
        const add = reading && extras(reading)
        const s = await run<{ config: Config; report: Report }>('solve', { id: r.id, transfer: reading?.transfer, extras: add?.set, ignore: reading?.scene_only_colours })
        if (add) s.report.explanations.push(...add.notes)
        return { ...s, reading, ai_error, reference_id: r.id } satisfies Direction
      }, (d) => {
        setDirections((x) => [...x.filter((y) => y.reference_id !== r.id), d])
        setEdits((x) => ({ ...x, [r.id]: { ...d.config, masks: x[r.id]?.masks ?? x[active]?.masks ?? [] } }))
        if (first) { setActive(r.id); setRefId(r.id); setMain('photo'); first = false }
      })
      if (current.current !== photo.id) return
    }
  }
  const mask = cfg.masks.find((m) => m.id === maskId) ?? null
  const setMask = (m: Mask) => setEdits((e) => { const c = e[active] ?? neutral(); return { ...e, [active]: { ...c, masks: c.masks.map((x) => (x.id === m.id ? m : x)) } } })
  function applyRecipe(r: Recipe) {
    if (!photo) return
    const key = 'r:' + r.name
    setEdits((e) => { const keep = Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('r:') || k === active)); return { ...keep, [key]: { ...recipeConfig(r, photo.film), masks: e[active]?.masks ?? [] } } })
    setActive(key); setTab('reference')
  }
  const pasted = useRef<(f: File[]) => void>(() => {})
  pasted.current = (f) => (photo ? addRefs(f) : load(f[0]))
  useEffect(() => {
    const on = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); pasted.current(f) } }
    addEventListener('paste', on)
    return () => removeEventListener('paste', on)
  }, [])
  const open = (id: string) => { setActive(id); if (id !== NONE && !id.startsWith('r:')) setRefId(id); setMain('photo') }
  const change = (c: Config) => setEdits((e) => ({ ...e, [active]: c }))
  const dropProps = {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setOver(true) },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) },
    onDrop: (e: DragEvent) => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files]; if (photo && main === 'references') addRefs(f); else load(f[0]) },
  }
  const creating = Object.entries(busy).some(([k, v]) => k.startsWith('dir-') && v)
  const label = (d: Direction) => d.reading?.style_label || 'Measured match'
  const file = <input ref={input} type="file" accept=".raf,.RAF,.jpg,.jpeg,.png,.webp" className="hidden" aria-label="Choose a photo" onChange={(e) => { load(e.target.files?.[0]); e.target.value = '' }} />

  if (!photo) return (
    <main className="flex h-full flex-col p-4" {...dropProps}>
      {file}
      <button onClick={() => input.current?.click()} disabled={uploading} className={`flex flex-1 flex-col items-center justify-center rounded-lg border px-6 text-center transition-colors ${over ? 'border-powder bg-panel' : 'border-line hover:bg-panel'}`}>
        <span className="text-3xl font-semibold tracking-tight">{uploading ? 'Opening your photo…' : 'Drop a photo here'}</span>
        <span className="mt-2 max-w-md text-dim">or click to choose one, or paste it. Fujifilm RAF, JPG, PNG or WebP. Your file stays in this browser; a smaller copy goes to Claude for the analysis.</span>
      </button>
      {errors.upload && <div className="mt-4"><Notice bad>{errors.upload}</Notice></div>}
    </main>
  )

  const nav = (on: boolean) => `flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left ${on ? 'bg-raised' : 'hover:bg-raised/60'}`
  return (
    <div className="flex min-h-full flex-col lg:grid lg:h-full lg:grid-cols-[220px_minmax(0,1fr)_350px]" {...dropProps}>
      {file}
      <aside className="border-line bg-panel p-3 lg:overflow-y-auto lg:border-r">
        <div className="flex items-center gap-3 lg:block">
          <button className="block shrink-0 overflow-hidden rounded-sm lg:w-full" onClick={() => setMain('photo')} aria-label="Show current photo"><img src={original} alt={photo.name} className="h-16 w-auto object-contain lg:h-auto lg:max-h-44 lg:w-full lg:object-cover" /></button>
          <div className="min-w-0 lg:mt-2"><p className="truncate font-semibold" title={photo.name}>{photo.name}</p>
            <div className="flex gap-3"><button className="link" disabled={uploading} onClick={() => input.current?.click()}>{uploading ? 'Opening…' : 'Replace'}</button><button className="link" onClick={removePhoto}>Remove</button></div></div>
        </div>
        {errors.upload && <div className="mt-3"><Notice bad>{errors.upload}</Notice></div>}
        <nav className="mt-3 flex flex-wrap gap-1 lg:block lg:space-y-1" aria-label="Steps">
          <div className="lg:w-full"><button className={nav(main === 'photo' && tab === 'analysis')} onClick={() => { setMain('photo'); setTab('analysis') }}>AI analysis<span className="text-dim">{busy.analysis ? 'Working' : analysis ? 'Ready' : ''}</span></button></div>
          <div className="lg:w-full"><button className={nav(main === 'references')} onClick={() => setMain('references')}>Visual references<span className="text-dim">{refs.length || ''}</span></button></div>
          <div className="lg:w-full"><button className={nav(main === 'recipes')} onClick={() => setMain('recipes')}>Film recipes<span className="text-dim">{RECIPES.length}</span></button></div>
        </nav>
        <h2 className="mt-4 px-3 text-dim">Editing directions</h2>
        <div className="mt-1 flex flex-wrap gap-1 lg:block lg:space-y-1">
          {directions.map((d, i) => (
            <button key={d.reference_id} className={nav(active === d.reference_id && main === 'photo')} aria-pressed={active === d.reference_id} onClick={() => { open(d.reference_id); setTab('reference') }}>
              <span className="flex min-w-0 items-center gap-2"><img src={refs.find((r) => r.id === d.reference_id)?.url} alt="" className="size-9 shrink-0 rounded-sm object-cover" /><span className="min-w-0"><span className="block truncate">{label(d)}</span><span className="block text-dim">Reference {'ABCDEFGHIJKLMNOPQR'[i]}</span></span></span>
            </button>
          ))}
          {recipe && <button className={nav(main === 'photo' && tab !== 'analysis')} aria-pressed onClick={() => { setMain('photo'); setTab('reference') }}><span className="min-w-0"><span className="block truncate">{recipe.name}</span><span className="block text-dim">{recipe.url ? 'Film recipe' : 'Film simulation'}</span></span></button>}
          <button className={nav(active === NONE && main === 'photo' && tab === 'adjust')} aria-pressed={active === NONE} onClick={() => { open(NONE); setTab('adjust') }}>My own edit</button>
          {creating && <div className="px-3 py-1"><Busy>Creating…</Busy></div>}
          {!directions.length && !creating && <p className="px-3 text-dim">Add references to create some.</p>}
        </div>
      </aside>

      <main className="flex h-[70vh] min-h-0 min-w-0 flex-col lg:h-full">
        {main === 'recipes' ? <Recipes key={photo.id} version={photo.url} film={photo.film} active={active} onPick={applyRecipe} onShow={() => setMain('photo')} /> : main === 'references' ? (
          <References refs={refs} done={directions.map((d) => d.reference_id)} queries={analysis?.search_queries ?? []} thinking={!!busy.analysis} error={errors.refs ?? ''} working={creating} selected={refId}
            onAdd={addRefs} onOpen={(id) => { setRefId(id); if (recipe) setActive(NONE); setTab('reference') }} onRemove={dropRef} onCreate={() => create(refs.filter((r) => !directions.some((d) => d.reference_id === r.id)).slice(0, 3))} />
        ) : <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div className="flex gap-1" role="group" aria-label="View">{VIEWS.map(([v, n]) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-md px-3 py-1.5 ${view === v ? 'bg-raised' : 'text-dim hover:text-ink'}`}>{n}</button>)}</div>
            <button className="btn-main" aria-expanded={exporting} onClick={() => setExporting(!exporting)}>Export</button>
          </div>
          <div className="px-4 pb-2 empty:hidden"><RawSwitch raw={raw} /></div>
          {exporting && <ExportBar photo={photo} config={cfg} label={proposal ? label(proposal) : recipe?.name ?? ''} untouched={untouched} />}
          {renderError && <div className="px-4 pb-2"><Notice bad>{renderError}</Notice></div>}
          <div className="min-h-0 flex-1 px-4 pb-4"><Stage photo={photo} reference={reference} referenceSrc={reference?.url ?? ''} view={view} original={original} edited={edited}
            layer={tab === 'masks' && view === 'edited' && mask ? <MaskLayer key={mask.id} mask={mask} ratio={photo.width / photo.height} show={showMask} brush={brush} onChange={setMask} onDraw={() => setShowMask(true)} /> : undefined} /></div>
        </>}
      </main>

      <aside className="flex min-h-0 flex-col border-line bg-panel lg:border-l">
        <div className="flex border-b border-line" role="tablist" aria-label="Details">
          {([['analysis', 'Analysis'], ['reference', recipe ? 'Recipe' : 'Reference'], ['adjust', 'Adjust'], ['masks', 'Masks']] as [Tab, string][]).map(([t, n]) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); if (t === 'adjust' || t === 'masks') setMain('photo'); if (t === 'masks') setView('edited') }} className={`flex-1 border-b-2 py-3 ${tab === t ? 'border-powder' : 'border-transparent text-dim hover:text-ink'}`}>{n}</button>)}
        </div>
        <div className="flex-1 overflow-y-auto p-4" role="tabpanel">
          {tab === 'analysis' && <AnalysisPanel photo={photo} film={photo.film && filmName(photo.film)} analysis={analysis} busy={!!busy.analysis} error={errors.analysis ?? ''} onRun={() => analyse(photo)} onSearch={() => setMain('references')} />}
          {tab === 'reference' && recipe && <RecipePanel recipe={recipe} shotOn={photo.film} onAdjust={() => { setMain('photo'); setTab('adjust') }} />}
          {tab === 'reference' && !recipe && <ReferencePanel reference={reference} direction={directions.find((d) => d.reference_id === refId) ?? null} own={photo.measured.palette} busy={!!busy[`dir-${refId}`]} error={errors[`dir-${refId}`] ?? ''} onRun={() => reference && create([reference])} onAdjust={() => { if (refId) open(refId); setTab('adjust') }} />}
          {tab === 'adjust' && <Adjust config={config} onChange={change} clear={untouched} onClear={() => change(neutral())} proposalName={recipe ? 'recipe' : 'AI edit'} onProposal={recipe ? () => change({ ...recipeConfig(recipe, photo.film), masks: cfg.masks }) : proposal && (() => change({ ...proposal.config, masks: cfg.masks }))} atProposal={recipe ? same({ ...cfg, masks: [] }, recipeConfig(recipe, photo.film)) : !!proposal && same({ ...cfg, masks: [] }, proposal.config)} />}
          {tab === 'masks' && <MaskPanel masks={cfg.masks} selected={mask?.id ?? null} show={showMask} brush={brush} onShow={setShowMask} onBrush={setBrush} onSelect={setMaskId} onChange={(masks) => change({ ...cfg, masks })} />}
        </div>
      </aside>
    </div>
  )
}

function ExportBar({ photo, config, label, untouched }: { photo: Photo; config: Config; label: string; untouched: boolean }) {
  const [format, setFormat] = useState<'jpg' | 'png'>('jpg')
  const [quality, setQuality] = useState(95)
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: string }>({})
  async function go() {
    setState({ busy: true })
    try {
      const type = format === 'jpg' ? 'image/jpeg' : 'image/png', slug = (t: string) => t.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
      const blob = await run<Blob>('export', { config, type, quality: quality / 100 })
      const filename = `${slug(photo.name.replace(/\.[^.]+$/, '')) || 'photo'}_${slug(label).toLowerCase().slice(0, 40) || 'edited'}.${format}`
      const downloads = await downloadsReady
      if (!downloads) throw new Error('Saving files is not available in this view. Open the page on claude.ai in a browser.')
      await downloads.save({ filename, data: format === 'jpg' ? withExif(blob, photo.segment) : blob })
      setState({ done: `Saved ${filename}.` })
    } catch (e) {
      const code = (e as { code?: string }).code
      setState(code === 'declined' ? {} : { error: code ? 'The file could not be saved. Try again, or open this page in a browser.' : (e as Error).message })
    }
  }
  return (
    <div className="mx-4 mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md bg-panel p-3">
      <fieldset className="flex gap-3"><legend className="sr-only">Format</legend>{(['jpg', 'png'] as const).map((f) => <label key={f} className="flex items-center gap-1.5"><input type="radio" name="format" className="accent-powder" checked={format === f} onChange={() => setFormat(f)} />{f.toUpperCase()}</label>)}</fieldset>
      {format === 'jpg' && <label className="flex items-center gap-2">Quality<input type="range" className="range max-w-32" min={60} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} /><span className="w-7 tabular-nums">{quality}</span></label>}
      <span className="text-dim">{photo.width} × {photo.height}</span>
      <button className="btn-main ml-auto" disabled={state.busy} onClick={go}>{state.busy ? 'Exporting, a few seconds…' : `Export ${format.toUpperCase()}`}</button>
      {(state.done || state.error || untouched) && <p role="status" className={`w-full ${state.error ? 'text-pop' : 'text-dim'}`}>{state.error || state.done || 'No edits yet: this exports a copy that looks like the original.'}</p>}
    </div>
  )
}
