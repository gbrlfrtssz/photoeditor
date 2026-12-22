import { useEffect, useRef, useState, type FormEvent } from 'react'
import { embedReady } from './claude'
import { Busy, Notice, Palette } from './ui'
import type { Reference } from './types'

const enc = encodeURIComponent
const SITES: [string, (q: string) => string][] = [
  ['Pinterest', (q) => `https://www.pinterest.com/search/pins/?q=${enc(q)}`],
  ['Instagram, through Google', (q) => `https://www.google.com/search?udm=2&q=${enc(q + ' photography site:instagram.com')}`],
  ['Behance', (q) => `https://www.behance.net/search/images?search=${enc(q)}`],
  ['500px', (q) => `https://500px.com/search?q=${enc(q)}&type=photos`],
  ['Google Images', (q) => `https://www.google.com/search?udm=2&q=${enc(q + ' photography')}`],
]

/** Unsplash's own results app, running with the person's Unsplash connector. */
function Unsplash({ query, onUse }: { query: string; onUse: () => void }) {
  const use = useRef(onUse)
  use.current = onUse
  const box = useRef<HTMLDivElement>(null), live = useRef<{ update: (c: object) => void; remove: () => void } | null>(null)
  const [off, setOff] = useState(false)
  useEffect(() => {
    let gone = false
    const call = { server: 'Unsplash', tool: 'search_photos', input: { query, per_page: 12 }, theme: 'dark' }
    if (live.current) { live.current.update(call); return }
    embedReady.then(async (embed) => {
      if (gone || !box.current) return
      if (!embed?.render) return setOff(true)
      try {
        const e = await embed.render(box.current, call)
        if (gone) return e.remove()
        live.current = e
        e.onMessage?.(() => use.current())
        e.onStatus((s) => setOff(s.status === 'blocked' || s.status === 'fallback'))
      } catch { setOff(true) }
    })
    return () => { gone = true }
  }, [query])
  useEffect(() => () => { live.current?.remove(); live.current = null }, [])
  return <>
    <div ref={box} title={`Unsplash photos: ${query}`} />
    {off && <Notice>Unsplash results cannot be shown here. Check that Unsplash is connected to Claude, or <a className="link" href={`https://unsplash.com/s/photos/${enc(query)}`} target="_blank" rel="noreferrer">open this search on Unsplash</a>.</Notice>}
  </>
}

export default function References({ refs, done, queries, thinking, error, working, selected, onAdd, onOpen, onRemove, onCreate }: { refs: Reference[]; done: string[]; queries: string[]; thinking: boolean; error: string; working: boolean; selected: string | null; onAdd: (f: File[]) => void; onOpen: (id: string) => void; onRemove: (id: string) => void; onCreate: () => void }) {
  const [query, setQuery] = useState(''), [text, setText] = useState('')
  const pick = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false), [asked, setAsked] = useState(false)
  useEffect(() => setAsked(false), [refs.length])
  useEffect(() => { if (!query && queries[0]) { setQuery(queries[0]); setText(queries[0]) } }, [queries, query])
  const todo = refs.filter((r) => !done.includes(r.id)).length
  const search = (e: FormEvent) => { e.preventDefault(); if (text.trim()) setQuery(text.trim()) }
  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto p-4 lg:p-6">
        <h2 className="text-xl font-semibold">Visual references</h2>
        <div ref={box} contentEditable suppressContentEditableWarning role="textbox" aria-label="Paste a reference photo here" spellCheck={false}
          onFocus={() => setReady(true)} onBlur={() => setReady(false)} onBeforeInput={(e) => e.preventDefault()} onKeyDown={(e) => { if (!e.ctrlKey && !e.metaKey && e.key !== 'Tab') e.preventDefault() }} onCut={(e) => e.preventDefault()}
          onPaste={(e) => { if (!e.clipboardData.files.length) { e.preventDefault(); onAdd([]) } }}
          className={`mt-3 cursor-pointer rounded-lg border px-4 py-5 caret-transparent outline-none ${ready ? 'border-powder bg-panel' : 'border-line hover:bg-panel'}`}>
          <span className="block text-lg font-semibold">{ready ? 'Now press Ctrl+V' : 'Click here, then press Ctrl+V'}</span>
          <span className="text-dim">Copy a photo you like from any site first (right-click, Copy image). The edit starts by itself. You can also drop a file here.</span>
        </div>
        <button className="btn mt-2" onClick={() => pick.current?.click()}>Choose a file</button>
        {asked && !error && <div className="mt-3"><Notice>Unsplash cannot hand its photo straight to this page. Right-click the photo and choose Copy image, then click the box above and press Ctrl+V.</Notice></div>}
        <input ref={pick} type="file" multiple accept=".jpg,.jpeg,.png,.webp" className="hidden" aria-label="Choose reference photos" onChange={(e) => { onAdd([...(e.target.files ?? [])]); e.target.value = '' }} />
        {error && <div className="mt-3"><Notice bad>{error}</Notice></div>}
        {refs.length > 0 && <ul className="mt-4 flex flex-wrap gap-3">
          {refs.map((r) => (
            <li key={r.id} className="w-40">
              <button className={`block w-full overflow-hidden rounded-sm ${selected === r.id ? 'outline-2 outline-offset-2 outline-powder' : ''}`} onClick={() => onOpen(r.id)}><img src={r.url} alt={`Reference ${r.name}`} className="h-28 w-full object-cover" /></button>
              <div className="mt-1"><Palette colours={r.measured.palette} /></div>
              <div className="mt-1 flex justify-between text-dim"><span>{done.includes(r.id) ? 'Applied' : 'New'}</span><button className="link" onClick={() => onRemove(r.id)}>Remove</button></div>
            </li>
          ))}
        </ul>}

        <h3 className="mt-7 text-lg font-semibold">Find some</h3>
        {thinking && !queries.length && <div className="mt-2"><Busy>Claude is writing searches from your photo…</Busy></div>}
        {queries.length > 0 && <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Searches written from your photo">{queries.map((q) => <button key={q} aria-pressed={q === query} className={q === query ? 'btn-main' : 'btn'} onClick={() => { setQuery(q); setText(q) }}>{q}</button>)}</div>}
        <form className="mt-3 flex gap-2" onSubmit={search}><input id="ref-search" className="field" aria-label="Search for references" placeholder="Or write your own search" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn" disabled={!text.trim()}>Search</button></form>
        {query && <>
          <p className="my-3 text-dim">Same search on {SITES.map(([n, f], i) => <span key={n}>{i > 0 && ', '}<a className="link" href={f(query)} target="_blank" rel="noreferrer">{n}</a></span>)}.</p>
          <p className="mb-3">To use one of these: right-click the photo, choose Copy image, then click the paste box above and press Ctrl+V. If your menu has no Copy image, download the photo and drop the file here.</p>
          <Unsplash query={query} onUse={() => { setAsked(true); box.current?.focus(); box.current?.scrollIntoView({ block: 'center' }) }} />
        </>}
      </div>
      {todo > 0 && <div className="flex items-center justify-between gap-3 border-t border-line bg-panel px-4 py-3 lg:px-6"><span>{todo === 1 ? 'One new reference' : `${todo} new references`}</span><button className="btn-main" disabled={working} onClick={onCreate}>{working ? 'Creating…' : todo === 1 ? 'Create editing direction' : `Create ${Math.min(3, todo)} editing directions`}</button></div>}
    </div>
  )
}
