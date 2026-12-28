import { useEffect, useState } from 'react'
import { downloadsReady, sampleReady } from './claude'
import { IconButton } from './chrome'
import { zip } from './zip'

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
/** An iPhone or iPad puts a download in Files. Photos is only reached from the phone's own share menu, and that opens only from a tap. */
const iphone = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
/** On a phone several photos are saved one by one, so they can go to the gallery; a ZIP cannot. Android's gallery shows downloaded photos. */
export const loose = iphone || (plain && /Android/.test(navigator.userAgent))
const sharing = (k: Kept[]) => k.map((f) => new File([f.data], f.name, { type: f.data.type }))
const canShare = (k: Kept[]) => { try { return iphone && !!navigator.canShare?.({ files: sharing(k) }) } catch { return false } }
export interface Kept { name: string; data: Blob }
let show: ((k: Kept[]) => void) | null = null
/** True when files can be handed over directly, so a ZIP makes sense. */
export const canSave = async () => !loose && ((plain && PUBLIC) || !!(await saver()))
/** Saves a file. Where the page may not do that, it shows the picture or video so the person can save it themselves. */
export async function save(files: Kept[]): Promise<'saved' | 'shown'> {
  if (iphone && show) { show(files); return 'shown' }
  return download(files)
}
/** A colour table. Claude hands over a ZIP, because it does not save .cube files. */
export async function saveCube(name: string, text: string): Promise<'zip' | 'file'> {
  const data = new Blob([text], { type: 'text/plain' })
  if (PUBLIC && plain) { await download([{ name, data }]); return 'file' }
  const d = await saver()
  if (!d) throw new Error('This view cannot save this file. Open gbrlfrtssz.github.io/photoeditor to save it.')
  await d.save({ filename: name.replace(/\.cube$/, '.zip'), data: await zip([{ name, data }]) })
  return 'zip'
}
async function download(files: Kept[]): Promise<'saved' | 'shown'> {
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
  const [files, setFiles] = useState<(Kept & { url: string })[]>([]), touch = matchMedia('(pointer: coarse)').matches, [ways, setWays] = useState({ share: false, file: false }), [note, setNote] = useState('')
  useEffect(() => { show = (k) => { setNote(''); setWays({ share: canShare(k), file: false }); if (iphone) (PUBLIC && plain ? Promise.resolve(true) : saver().then((d) => !!d)).then((file) => setWays((w) => ({ ...w, file }))); setFiles((old) => { old.forEach((f) => URL.revokeObjectURL(f.url)); return k.map((f) => ({ ...f, url: URL.createObjectURL(f.data) })) }) }; return () => { show = null } }, [])
  if (!files.length) return null
  const video = files[0].data.type.startsWith('video/'), close = () => { files.forEach((f) => URL.revokeObjectURL(f.url)); setFiles([]) }
  const what = files.length > 1 ? 'them' : 'it', hold = video ? 'Press and hold the video and choose Save.' : `Press and hold ${files.length > 1 ? 'each photo' : 'the photo'}, then choose Save to Photos.`
  const gallery = async () => {
    try { await navigator.share({ files: sharing(files) }); setNote(`Done. If you chose Save, look for ${what} in Photos.`) } catch (e) {
      if ((e as Error).name === 'AbortError') return
      setWays((w) => ({ ...w, share: false })); setNote(`The menu could not open here. ${hold}`)
    }
  }
  return (
    <section className="layer rise !z-[80]" aria-label="Ready to save" onDragOver={(e) => e.stopPropagation()}>
      <div className="top !grid-cols-[1fr_auto]"><h2>{video ? 'Your video is ready' : files.length > 1 ? 'Your photos are ready' : 'Your photo is ready'}</h2><IconButton icon="close" label="Back to editing" onClick={close} /></div>
      <div className="body">
        <p className="mb-5 max-w-prose text-[18px]" role="status">{note || (ways.share ? `Tap Save to gallery, then choose Save ${video ? 'Video' : files.length > 1 ? `${files.length} Images` : 'Image'} in the menu.` : iphone ? hold : video ? (touch ? 'Press and hold the video and choose Save. Some phones do not offer that here; then open this page on a computer, or while signed in to Claude.' : 'Right-click the video and choose Save video as.') : touch ? 'Press and hold the photo, then choose Save to Photos or Download image.' : 'Right-click the photo and choose Save image as.')}</p>
        <div className={files.length > 1 ? 'grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4' : ''}>{files.map((f) => (video ? <video key={f.url} src={f.url} controls playsInline className="max-h-[68dvh] max-w-full" /> : <figure key={f.url}><img src={f.url} alt={f.name} className={files.length > 1 ? 'w-full' : 'max-h-[68dvh] max-w-full'} />{files.length > 1 && <figcaption className="mt-1 truncate text-dim">{f.name}</figcaption>}</figure>))}</div>
      </div>
      {ways.share || ways.file ? <div className="foot hand-over">{ways.file && <button className="quiet" onClick={() => download(files).catch((e) => { if ((e as { code?: string }).code !== 'declined') setNote(`The file could not be saved. ${hold}`) })}>{files.length > 1 ? 'Save as files' : 'Save as a file'}</button>}{ways.share && <button className="btn-main" onClick={gallery}>Save to gallery</button>}</div> : <span />}
    </section>
  )
}
