import { useEffect, useRef, useState, type RefObject } from 'react'
import { embedReady, mcpReady } from './claude'
import { Busy, Notice } from './ui'

export interface Item { id: string; title: string; by: string; hash: string; ratio: number; page: string; file: string; image: string; small: string }
const TOOL = ['Unsplash', 'search_photos'] as const
const web = (v: unknown) => { try { const u = new URL(String(v)); return u.protocol === 'https:' && /(^|\.)unsplash\.com$/.test(u.hostname) ? u.href : '' } catch { return '' } }

/** Unsplash finds nothing for many three-word searches, so an empty one is tried again with a word less. */
export function simpler(query: string): string[] {
  const w = query.split(/\s+/).filter(Boolean)
  return [...new Set([w, w.slice(1), w.slice(0, -1), w.length > 2 ? [w[0], w[w.length - 1]] : w, w.slice(-1)].map((x) => x.join(' ')).filter(Boolean))]
}
const asked = new Map<string, Promise<{ query: string; items: Item[] }>>()
export function find(query: string): Promise<{ query: string; items: Item[] }> {
  let p = asked.get(query)
  if (!p) {
    p = (async () => {
      const mcp = await mcpReady
      if (!mcp) throw new Error('off')
      let best = { query, items: [] as Item[] }
      for (const q of simpler(query)) {
        const r = (await mcp.callTool(...TOOL, { query: q, per_page: 24 })).payload as { results?: Record<string, any>[] } | undefined
        const items = (r?.results ?? []).map((x) => ({ id: String(x.id), title: String(x.short_description || x.alt_description || 'Photo').slice(0, 90), by: String(x.user?.name ?? '').slice(0, 60), hash: String(x.blur_hash ?? ''), ratio: Math.min(2.4, Math.max(0.5, (x.width || 3) / (x.height || 2))), page: web(x.links?.html), file: web(x.links?.download), image: web(x.urls?.regular), small: web(x.urls?.small) })).filter((x) => x.page)
        if (items.length > best.items.length) best = { query: q, items }
        if (items.length >= 6) break
      }
      return best
    })()
    asked.set(query, p); p.catch(() => asked.delete(query))
  }
  return p
}

/** Unsplash asks to be told when one of its photos is used. */
export const used = (id: string) => mcpReady.then((m) => m?.callTool('Unsplash', 'download_asset', { asset_id: id })).catch(() => {})

const C = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~', n83 = (s: string) => [...s].reduce((n, c) => n * 83 + C.indexOf(c), 0)
/** Decodes a BlurHash (blurha.sh): the photo's colours and light as a few waves. */
function drawHash(c: HTMLCanvasElement, h: string) {
  if (h.length < 6) return
  const f = n83(h[0]), nx = (f % 9) + 1, ny = Math.floor(f / 9) + 1, x = c.getContext('2d')
  if (!x || h.length !== 4 + 2 * nx * ny) return
  const lin = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, out = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055), m = (n83(h[1]) + 1) / 166, ac = (v: number) => { const t = (v - 9) / 9; return Math.sign(t) * t * t * m }
  const v = Array.from({ length: nx * ny }, (_, i) => { const n = n83(i ? h.slice(4 + i * 2, 6 + i * 2) : h.slice(2, 6)); return i ? [ac(Math.floor(n / 361)), ac(Math.floor(n / 19) % 19), ac(n % 19)] : [lin(n >> 16), lin((n >> 8) & 255), lin(n & 255)] })
  const W = c.width, H = c.height, d = x.createImageData(W, H)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const s = [0, 0, 0]; for (let q = 0; q < ny; q++) for (let p = 0; p < nx; p++) { const b = Math.cos((Math.PI * i * p) / W) * Math.cos((Math.PI * j * q) / H), k = v[q * nx + p]; s[0] += k[0] * b; s[1] += k[1] * b; s[2] += k[2] * b } d.data.set([out(s[0]), out(s[1]), out(s[2]), 255], (j * W + i) * 4) }
  x.putImageData(d, 0, 0)
}
const Blur = ({ hash, ratio }: { hash: string; ratio: number }) => { const c = useRef<HTMLCanvasElement>(null); useEffect(() => drawHash(c.current!, hash), [hash]); return <canvas ref={c} width={32} height={32} className="block w-full bg-raised" style={{ aspectRatio: ratio }} aria-hidden /> }

/**
 * Unsplash's own results app where Claude can show it, which is in a browser on a computer. On phones it usually cannot,
 * and this page may not load pictures from Unsplash itself. There, the same results come as a list: each photo's colours,
 * what it shows, and a link that saves it.
 */
export default function Unsplash({ query, box }: { query: string; box: RefObject<HTMLDivElement | null> }) {
  const live = useRef<{ update: (c: object) => void; remove: () => void } | null>(null), [touch] = useState(() => matchMedia('(pointer: coarse)').matches)
  const [panel, setPanel] = useState<'wait' | 'on' | 'off'>('wait'), [found, setFound] = useState<{ asked: string; query: string; items: Item[] } | null>(null), [error, setError] = useState('')
  const now = found?.asked === query ? found : null
  useEffect(() => {
    let gone = false
    setError('')
    find(query).then((r) => !gone && setFound({ asked: query, ...r }), (e) => !gone && setError((e as { code?: string }).code ?? 'off'))
    return () => { gone = true }
  }, [query])
  // The panel starts once it is known which words find something; if that cannot be asked, with the words as they are.
  const words = now ? now.query : error ? query : ''
  useEffect(() => {
    if (!words) return
    let gone = false
    const call = { server: TOOL[0], tool: TOOL[1], input: { query: words, per_page: 12 }, theme: 'dark' }
    if (live.current) { live.current.update(call); return }
    const late = setTimeout(() => setPanel((p) => (p === 'wait' ? 'off' : p)), touch ? 2500 : 9000)
    embedReady.then(async (embed) => {
      if (gone || !box.current) return
      if (!embed?.render) return setPanel('off')
      try {
        const e = await embed.render(box.current, call)
        if (gone) return e.remove()
        live.current = e
        const say = (s: string) => setPanel(s === 'live' ? 'on' : s === 'blocked' || s === 'fallback' ? 'off' : (p) => p)
        say(e.status); e.onStatus((s) => say(s.status))
      } catch { setPanel('off') }
    })
    return () => { gone = true; clearTimeout(late) }
  }, [words, box, touch])
  useEffect(() => () => { live.current?.remove(); live.current = null }, [])
  const site = <a className="link" href={`https://unsplash.com/s/photos/${encodeURIComponent(words || query)}`} target="_blank" rel="noreferrer">Open this search on Unsplash</a>
  return <>
    {now && now.items.length > 0 && now.query !== query && <p className="mb-2 text-dim">Nothing much for “{query}”, so this shows “{now.query}”.</p>}
    {panel === 'on' && now && now.items.length > 0 && <section aria-label="Copy or save a photo" className="mb-4">
      <p className="mb-2">Copy is blocked in the panel’s menu? Open the photo on its own here; there, right-click and Copy image works. These are in the same order as the panel.</p>
      <ul className="flex gap-2 overflow-x-auto pb-2">{now.items.slice(0, 12).map((x) => <li key={x.id} className="flex w-60 shrink-0 gap-3 rounded-md bg-panel p-2">
        <span className="w-14 shrink-0 self-start overflow-hidden rounded-sm"><Blur hash={x.hash} ratio={1} /></span>
        <span className="min-w-0"><span className="block truncate first-letter:uppercase" title={x.title}>{x.title}</span><span className="block truncate text-dim">{x.by}</span>
          <span className="flex gap-3">{x.image && <a className="link" href={x.image} target="_blank" rel="noreferrer" onClick={() => used(x.id)}>Open to copy</a>}{x.file && <a className="link" href={x.file} target="_blank" rel="noreferrer">Save</a>}</span></span></li>)}</ul>
    </section>}
    <div ref={box} hidden={panel === 'off'} title={`Unsplash photos: ${words}`} />
    {!words ? <Busy>Searching Unsplash…</Busy> : panel === 'off' && (now?.items.length ? <>
      <p className="mb-3">Photos from Unsplash cannot be shown inside this page here, so you see the colours of each one. {touch ? 'Save the ones you like, then tap Upload photos.' : 'Open one, right-click it and choose Copy image, then paste it here. Or save it and drop the file.'}</p>
      <ul className="columns-2 gap-3 sm:columns-3 xl:columns-4" aria-label="Unsplash results">{now.items.map((x) => <li key={x.id} className="mb-4 break-inside-avoid">
        <a href={x.page} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-sm" aria-label={`See ${x.title} on Unsplash`}><Blur hash={x.hash} ratio={x.ratio} /></a>
        <p className="mt-1 leading-snug first-letter:uppercase">{x.title}</p><p className="text-dim">{x.by}</p>
        <p className="flex gap-4 py-1"><a className="link py-1" href={x.image || x.page} target="_blank" rel="noreferrer" onClick={() => used(x.id)}>Open</a>{x.file && <a className="link py-1" href={x.file} target="_blank" rel="noreferrer">Save it</a>}</p></li>)}</ul>
      <p>{site}</p></>
      : now ? <Notice>Unsplash found nothing for “{query}”. Try one or two simple words.</Notice>
      : <Notice>{error === 'needs_reauth' ? 'Your Unsplash connection has expired. Connect it again in Claude. ' : error === 'server_not_connected' || error === 'server_not_found' ? 'Unsplash is not connected to your Claude account. ' : 'Unsplash results cannot be shown here. '}{site}.</Notice>)}
  </>
}
