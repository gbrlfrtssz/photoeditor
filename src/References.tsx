import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import { IconButton, Segments } from './chrome'
import type { Desktop } from './claude'
import { MAX_REFS } from './config'
import { PUBLIC } from './open'
import { Mark } from './pencil'
import { bring, gallery, search, searchUnsplash, type Found } from './openverse'
import { openPictures, readTransfer, type Pickup } from './pickup'
import { Busy, Notice, Palette } from './ui'
import Unsplash from './Unsplash'
import type { Reference } from './types'

const enc = encodeURIComponent
const SITES: [string, (q: string) => string][] = [
  ['Pinterest', (q) => `https://www.pinterest.com/search/pins/?q=${enc(q)}`],
  ['Instagram (Google)', (q) => `https://www.google.com/search?udm=2&q=${enc(q + ' photography site:instagram.com')}`],
  ['Behance', (q) => `https://www.behance.net/search/images?search=${enc(q)}`],
  ['Flickr', (q) => `https://www.flickr.com/search/?text=${enc(q)}`],
  ['Pexels', (q) => `https://www.pexels.com/search/${enc(q)}/`],
  ['Openverse', (q) => `https://openverse.org/search/image?q=${enc(q)}`],
  ['500px', (q) => `https://500px.com/search?q=${enc(q)}&type=photos`],
  ['Google Images', (q) => `https://www.google.com/search?udm=2&q=${enc(q + ' photography')}`],
]

/** Openverse results with one click to pick each and one button to use them all. Only in the installed app. */
function FreePhotos({ query, room, api, unsplash, onUse }: { unsplash: boolean; query: string; room: number; api: Desktop; onUse: (f: Promise<Pickup>) => Promise<void> }) {
  const [list, setList] = useState<Found[]>([]), [page, setPage] = useState(1), [end, setEnd] = useState(false), [busy, setBusy] = useState(''), [error, setError] = useState(''), [on, setOn] = useState<string[]>([])
  const turn = useRef(0)
  const load = async (n: number) => {
    const id = ++turn.current
    setBusy(unsplash ? 'Searching Unsplash…' : 'Searching Flickr, Wikimedia Commons and museums…'); setError('')
    try { const more = await (unsplash ? searchUnsplash : search)(api, query, n); if (id !== turn.current) return; setList((x) => (n === 1 ? more : [...x, ...more.filter((m) => !x.some((y) => y.id === m.id))])); setPage(n); setEnd(unsplash || !more.length || n >= 12) } catch (e) { if (id === turn.current) setError((e as Error).message) } finally { if (id === turn.current) setBusy('') }
  }
  useEffect(() => { setList([]); setOn([]); load(1); return () => { turn.current++ } }, [query])
  const use = async () => { setBusy('Bringing the photos in…'); setError(''); try { const f = await bring(api, list.filter((x) => on.includes(x.id))); setOn([]); setBusy(''); await onUse(openPictures(f)) } catch (e) { setError((e as Error).message) } finally { setBusy('') } }
  return <div>
    {on.length > 0 && <div className="sticky top-0 z-10 mb-2 flex items-center justify-between gap-3 rounded-full bg-raised py-2 pr-2 pl-4"><span>{on.length === 1 ? '1 photo picked' : `${on.length} photos picked`}</span><button className="btn-main" disabled={!!busy} onClick={use}>{on.length === 1 ? 'Use this photo' : `Use ${on.length} photos`}</button></div>}
    <ul className="columns-2 gap-2 sm:columns-3 xl:columns-4">{list.map((x) => <li key={x.id} className="mb-3 break-inside-avoid">
      <button className={`block w-full overflow-hidden rounded-sm ${on.includes(x.id) ? 'outline-3 -outline-offset-3 outline-powder' : ''}`} aria-pressed={on.includes(x.id)} disabled={!on.includes(x.id) && on.length >= room} onClick={() => setOn((o) => (o.includes(x.id) ? o.filter((i) => i !== x.id) : [...o, x.id]))}><img src={x.thumb} alt={x.title} className="w-full" /></button>
      <p className="mt-0.5 truncate text-dim"><a className="link" href={x.page || undefined} target="_blank" rel="noreferrer" title={x.title}>{x.by}</a>, {x.licence}</p></li>)}</ul>
    {error && <Notice bad onRetry={() => load(list.length ? page + 1 : 1)}>{error}</Notice>}
    {busy ? <Busy>{busy}</Busy> : !error && (list.length ? !end && <button className="btn" onClick={() => load(page + 1)}>Show more</button> : <p className="text-dim">No free photos match this search. Try fewer or simpler words.</p>)}
  </div>
}

const KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd+V' : 'Ctrl+V'
/** ready: paste works now. results: the keyboard is inside the Unsplash panel. away: it is outside this page. */
type Focus = 'ready' | 'results' | 'away'

/**
 * Pasting and dropping work anywhere on the page while this view is open.
 * A click in the Unsplash panel moves the keyboard into that frame, where this page cannot hear a paste. It is only taken
 * back once the pointer has left the panel for a moment: doing it earlier gets in the way of the panel's own menu, where
 * Copy image is chosen. Someone who tabs into the panel keeps the keyboard there.
 */
function usePickup(tray: RefObject<HTMLDivElement | null>, results: RefObject<HTMLDivElement | null>, take: (p: Promise<Pickup>) => void) {
  const [focus, setFocus] = useState<Focus>('ready'), [over, setOver] = useState(false), [picked, setPicked] = useState(false)
  const latest = useRef(take)
  latest.current = take
  useEffect(() => {
    const quit = new AbortController(), o = { signal: quit.signal, capture: true }
    let timer = 0, tabbed = 0
    const frame = () => { const el = document.activeElement as HTMLElement | null; return el?.tagName === 'IFRAME' && results.current?.contains(el) ? el : null }
    const look = () => setFocus(!document.hasFocus() ? 'away' : frame() ? 'results' : 'ready')
    const back = () => { timer = 0; if (frame() && document.hasFocus()) tray.current?.focus({ preventScroll: true }); look() }
    addEventListener('blur', () => setTimeout(() => { look(); if (frame() && performance.now() - tabbed > 500) setPicked(true) }), { signal: quit.signal })
    addEventListener('focus', look, { signal: quit.signal })
    addEventListener('focusin', look, o)
    document.addEventListener('visibilitychange', look, o)
    addEventListener('pointermove', (e) => { if (frame() && !results.current?.contains(e.target as Node) && performance.now() - tabbed > 500) timer ||= window.setTimeout(back, 450); else look() }, o)
    addEventListener('keydown', (e) => { if (e.key === 'Tab') tabbed = performance.now() }, o)
    addEventListener('paste', (e) => {
      if ((e.target as HTMLElement).closest?.('input, textarea') && !e.clipboardData?.files.length) return
      e.preventDefault(); e.stopPropagation()
      latest.current(readTransfer(e.clipboardData, 'paste'))
    }, o)
    addEventListener('dragover', (e) => { e.preventDefault(); setOver(true) }, o)
    addEventListener('dragleave', (e) => { if (!e.relatedTarget) setOver(false) }, o)
    addEventListener('drop', (e) => { e.preventDefault(); setOver(false); latest.current(readTransfer(e.dataTransfer, 'drop')) }, o)
    look()
    return () => { quit.abort(); clearTimeout(timer) }
  }, [tray, results])
  return { focus, over, picked, setPicked }
}

export default function References({ refs, done, queries, thinking, error, working, selected, keep, onAdd, onOpen, onShow, onRemove, onCreate, onClose }: { onClose: () => void; refs: Reference[]; done: string[]; queries: string[]; thinking: boolean; error: string; working: boolean; selected: string | null; keep: RefObject<boolean>; onAdd: (f: File[]) => void | Promise<void>; onOpen: (id: string) => void; onShow: (id: string) => void; onRemove: (id: string) => void; onCreate: () => void }) {
  const [query, setQuery] = useState(''), [text, setText] = useState('')
  const pick = useRef<HTMLInputElement>(null), tray = useRef<HTMLDivElement>(null), results = useRef<HTMLDivElement>(null)
  const [note, setNote] = useState(''), [opening, setOpening] = useState(false), [stay, setStay] = useState(keep.current)
  const [free, setFree] = useState<Awaited<ReturnType<typeof gallery>>>(null), [source, setSource] = useState<'free' | 'unsplash'>('unsplash')
  useEffect(() => { gallery().then((g) => { setFree(g); if (g?.ready) setSource('free') }) }, [])
  const started = useRef(new Set<string>())
  async function take(found: Promise<Pickup>) {
    setNote(''); setOpening(true)
    try {
      const { files, note: why } = await found
      setNote(why)
      if (files.length) { setPicked(false); await onAdd(files) }
    } finally { setOpening(false) }
  }
  const { focus, over, picked, setPicked } = usePickup(tray, results, take)
  useEffect(() => { if (!query && queries[0]) { setQuery(queries[0]); setText(queries[0]) } }, [queries, query])
  const fresh = refs.filter((r) => !done.includes(r.id)), todo = fresh.length
  // While picking several, a photo added during another edit starts as soon as that one ends. Each is tried once.
  useEffect(() => {
    if (working || !stay) return
    const next = fresh.filter((r) => !started.current.has(r.id))
    if (next.length) { fresh.forEach((r) => started.current.add(r.id)); onCreate() }
  })
  const search = (e: FormEvent) => { e.preventDefault(); if (text.trim()) setQuery(text.trim()) }
  const touch = matchMedia('(pointer: coarse)').matches, full = refs.length >= MAX_REFS
  const title = over ? 'Drop to use as references' : opening ? 'Opening the photos…' : full ? `${MAX_REFS} references is the limit. Remove one to add another.` : touch ? 'Copy a photo, then hold here and choose Paste'
    : focus === 'away' || focus === 'results' ? `Copied it? Click here, then press ${KEY}` : picked ? `Now press ${KEY}` : `Copy a photo, then press ${KEY}`
  const help = picked && focus === 'results' ? 'Right-click the photo and choose Copy image first.' : picked ? 'Copy blocked in that menu? Use Open to copy, above the results.' : touch ? 'Or tap Upload photos and choose one or several.' : "Or drop photos here, one or several. Each becomes an edit."
  return (
    <section className="layer rise" aria-label="Find references">
      <div className="top">
        <h2>Find references</h2>
        <form onSubmit={search} className="flex items-end gap-2"><input id="ref-search" type="search" className="find" aria-label="Search for references" placeholder="Write a search, such as misty lake" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn" disabled={!text.trim()}>Search</button></form>
        <IconButton icon="close" label="Close references" onClick={onClose} />
      </div>
      <div className="body">
        <div className="flex flex-wrap items-center gap-3">
          <div ref={tray} contentEditable={!full} suppressContentEditableWarning role="textbox" aria-label="Paste or drop a reference photo" tabIndex={0} inputMode="none" spellCheck={false}
            onBeforeInput={(e) => e.preventDefault()} onKeyDown={(e) => { if (!e.ctrlKey && !e.metaKey && e.key !== 'Tab') e.preventDefault() }} onCut={(e) => e.preventDefault()} onDragStart={(e) => e.preventDefault()}
            className={`min-w-60 flex-1 cursor-default rounded-2xl px-5 py-3 caret-transparent outline-none select-none transition-colors ${over || (picked && focus === 'ready') ? 'bg-powder text-raven [&_span]:!text-raven' : 'bg-raised'}`}>
            <span className="block text-[17px] font-semibold">{title}</span>
            <span className="block min-h-[2lh] text-dim sm:min-h-0">{help}</span>
          </div>
          <button className="btn-main" onClick={() => pick.current?.click()}>Upload photos</button>
        </div>
        <input ref={pick} type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif,image/gif" className="hidden" aria-label="Choose reference photos" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) take(openPictures(f)) }} />
        <div role="status">{(note || error) && <div className="mt-2"><Notice bad>{note || error}</Notice></div>}</div>
        <label className="mt-2 flex w-fit items-center gap-2"><input type="checkbox" className="accent-powder" checked={stay} onChange={(e) => { keep.current = e.target.checked; setStay(e.target.checked); fresh.forEach((r) => started.current.add(r.id)) }} />Stay here to pick several</label>
        {refs.length > 0 && <ul className="mt-3 flex flex-wrap gap-3">
          {refs.map((r) => (
            <li key={r.id} className="w-40">
              <button className="relative block w-full" onClick={() => onOpen(r.id)}><img src={r.url} alt={`Reference ${r.name}`} className="h-28 w-full object-cover" />{selected === r.id && <Mark />}</button>
              <div className="mt-1"><Palette colours={r.measured.palette} /></div>
              <div className="mt-1 flex justify-between text-dim">{done.includes(r.id) ? <button className="link" onClick={() => onShow(r.id)}>See the edit</button> : <span>New</span>}<button className="link" onClick={() => onRemove(r.id)}>Remove</button></div>
            </li>
          ))}
        </ul>}

        {thinking && !queries.length && <div className="mt-3"><Busy>Claude is writing searches from your photo…</Busy></div>}
        {queries.length > 0 && <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Searches written from your photo">{queries.map((q) => <button key={q} aria-pressed={q === query} className={`btn ${q === query ? '!bg-powder !text-raven' : ''}`} onClick={() => { setQuery(q); setText(q) }}>{q}</button>)}</div>}
        {query && <>
          <p className="mt-3">Same search on {[['Unsplash', (q: string) => `https://unsplash.com/s/photos/${enc(q)}`] as const, ...SITES].map(([n, f], i) => <span key={n}>{i > 0 && ', '}<a className="link" href={f(query)} target="_blank" rel="noreferrer">{n}</a></span>)}.</p>
          <p className="mb-3 text-dim">{free?.ready ? 'With one of these in a window beside this one, drag a photo straight in, or click photos below to pick them.' : touch ? 'Open one, save a photo to your phone, then come back and tap Upload photos.' : `With one of these in a window beside this one, drag a photo straight in.${PUBLIC ? ' Or copy it there and paste it above.' : ' Photos in the panel below cannot be dragged, so copy them.'}`}</p>
          {!PUBLIC && <>
          {free?.ready && <Segments label="Photo source" value={source} options={[['free', 'Flickr, Wikimedia, museums'], ['unsplash', 'Unsplash']]} onChange={setSource} className="mb-3" />}
          {free?.ready ? <FreePhotos key={source} unsplash={source === 'unsplash'} query={query} room={MAX_REFS - refs.length} api={free.api} onUse={take} /> : <Unsplash query={query} box={results} />}
          {free?.install && <div className="mt-8 max-w-prose"><p className="mb-2 text-dim">Installed as an app, this page shows Unsplash, Flickr, Wikimedia Commons and museum photos here, and one click uses them, with nothing to copy. A browser page is not allowed to load them. The app will ask to run programs; that is for downloading the photos.</p><button className="btn" onClick={() => free.api.install[free.install!]!().then(() => gallery().then(setFree), () => setNote('Claude could not install the app here. Use Install as app in the menu of this artifact.'))}>{free.install === 'open' ? 'Open the app' : 'Install as app'}</button></div>}
          </>}
        </>}
      </div>
      {todo > 0 ? <div className="foot"><span>{todo === 1 ? 'One new reference' : `${todo} new references`}</span><button className="btn-main" disabled={working} onClick={onCreate}>{working ? 'Creating…' : todo === 1 ? 'Create editing direction' : `Create ${todo} editing directions`}</button></div> : <span />}
    </section>
  )
}
