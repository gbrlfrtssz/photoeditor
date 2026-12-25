import { useEffect, useState } from 'react'
import { downloadsReady, sampleReady } from './claude'
import { IconButton } from './chrome'

/** The version anyone can open with a link, on claude.ai or as a plain website. It needs no account: what Claude does only appears for people who have it. Built with `vite build --mode public`. */
export const PUBLIC = import.meta.env.MODE === 'public'
let ai = !PUBLIC
const tell = new Set<() => void>()
if (PUBLIC) sampleReady.then((s) => { if (s) { ai = true; tell.forEach((f) => f()) } })
export const hasAI = () => ai
export function useAI() { const [v, set] = useState(ai); useEffect(() => { const f = () => set(ai); f(); tell.add(f); return () => { tell.delete(f) } }, []); return v }

/** Outside claude.ai, such as on GitHub Pages: files download the normal way and there is no Claude to sign in to. */
export const plain = !(window as unknown as { claude?: unknown }).claude, born = performance.now()
/** Null can take a minute to arrive on a shared page, so the wait ends a few seconds after the page opened. */
const saver = () => (PUBLIC ? Promise.race([downloadsReady, new Promise<null>((y) => setTimeout(() => y(null), Math.max(300, 6000 - (performance.now() - born))))]) : downloadsReady)
export interface Kept { name: string; data: Blob }
let show: ((k: Kept[]) => void) | null = null
/** True when files can be handed over directly, so a ZIP makes sense. */
export const canSave = async () => (plain && PUBLIC) || !!(await saver())
/** Saves a file. Where the page may not do that, it shows the picture or video so the person can save it themselves. */
export async function save(files: Kept[]): Promise<'saved' | 'shown'> {
  if (PUBLIC && plain) {
    for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f.data); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000) }
    return 'saved'
  }
  const d = await saver()
  if (d) { for (const f of files) await d.save({ filename: f.name, data: f.data }); return 'saved' }
  if (!PUBLIC || !show) throw new Error('This view cannot save files. Open the page on claude.ai in a browser.')
  show(files)
  return 'shown'
}
/** The finished files, for saving by hand. */
export function Finished() {
  const [files, setFiles] = useState<(Kept & { url: string })[]>([]), touch = matchMedia('(pointer: coarse)').matches
  useEffect(() => { show = (k) => setFiles((old) => { old.forEach((f) => URL.revokeObjectURL(f.url)); return k.map((f) => ({ ...f, url: URL.createObjectURL(f.data) })) }); return () => { show = null } }, [])
  if (!files.length) return null
  const video = files[0].data.type.startsWith('video/'), close = () => { files.forEach((f) => URL.revokeObjectURL(f.url)); setFiles([]) }
  return (
    <section className="layer rise !z-[80]" aria-label="Ready to save" onDragOver={(e) => e.stopPropagation()}>
      <div className="top !grid-cols-[1fr_auto]"><h2>{video ? 'Your video is ready' : files.length > 1 ? 'Your photos are ready' : 'Your photo is ready'}</h2><IconButton icon="close" label="Back to editing" onClick={close} /></div>
      <div className="body">
        <p className="mb-5 max-w-prose text-[18px]">{video ? (touch ? 'Press and hold the video and choose Save. Some phones do not offer that here; then open this page on a computer, or while signed in to Claude.' : 'Right-click the video and choose Save video as.') : touch ? 'Press and hold the photo, then choose Save to Photos or Download image.' : 'Right-click the photo and choose Save image as.'}</p>
        <div className={files.length > 1 ? 'grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4' : ''}>{files.map((f) => (video ? <video key={f.url} src={f.url} controls playsInline className="max-h-[68dvh] max-w-full" /> : <figure key={f.url}><img src={f.url} alt={f.name} className={files.length > 1 ? 'w-full' : 'max-h-[68dvh] max-w-full'} />{files.length > 1 && <figcaption className="mt-1 truncate text-dim">{f.name}</figcaption>}</figure>))}</div>
      </div><span />
    </section>
  )
}
