/* Opens photos and clips for the reel and keeps the pictures that the preview draws. */
import { run } from '../engineClient'
import { isRaf, rafJpeg, readExif } from '../exif'
import { recipeConfig, RECIPES, SIMS } from '../recipeData'
import type { Media } from './model'

const LONG = 2880, SCREEN = 1700
const wait = (v: HTMLVideoElement, ok: string) => new Promise<void>((yes, no) => { const done = () => { v.removeEventListener(ok, done); v.removeEventListener('error', bad); clearTimeout(t) ; yes() }, bad = () => { clearTimeout(t); no(new Error('This clip could not be opened. Chrome and Edge play MP4 with H.264; HEVC clips from a phone or action camera depend on the computer.')) }, t = setTimeout(bad, 12000); v.addEventListener(ok, done); v.addEventListener('error', bad) })
async function thumbnail(src: CanvasImageSource, w: number, h: number) {
  const s = Math.max(120 / w, 120 / h), c = new OffscreenCanvas(120, 120), x = c.getContext('2d')!
  x.imageSmoothingQuality = 'high'; x.drawImage(src, 60 - (w * s) / 2, 60 - (h * s) / 2, w * s, h * s)
  return URL.createObjectURL(await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 }))
}
const shrink = async (b: Blob) => { const f = await createImageBitmap(b), s = Math.min(1, SCREEN / Math.max(f.width, f.height)); if (s === 1) return f; const o = await createImageBitmap(f, { resizeWidth: Math.round(f.width * s), resizeHeight: Math.round(f.height * s), resizeQuality: 'high' }); f.close(); return o }

export async function openMedia(file: File, graded = false): Promise<Media> {
  const base = { id: crypto.randomUUID(), name: file.name || 'photo.jpg', looked: null, graded, ai: false }
  if (file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(file.name)) {
    const v = document.createElement('video')
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(file)
    const ready = wait(v, 'loadeddata')
    v.load()
    try { await ready } catch (e) { URL.revokeObjectURL(v.src); throw e }
    if (!v.videoWidth) { URL.revokeObjectURL(v.src); throw new Error('This file has no picture this browser can show.') }
    return { ...base, kind: 'clip', width: v.videoWidth, height: v.videoHeight, duration: Number.isFinite(v.duration) ? v.duration : 0, file, bitmap: null, video: v, thumb: await thumbnail(v, v.videoWidth, v.videoHeight), facts: '', film: null }
  }
  if (!isRaf(file) && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Use JPG, PNG, WebP or RAF photos, and MP4, MOV or WebM clips.')
  const jpeg = isRaf(file) ? await rafJpeg(file) : file, [exif, r] = await Promise.all([readExif(jpeg), run<{ width: number; height: number; blob: Blob }>('look', { file: jpeg, config: null, size: LONG })])
  const bitmap = await shrink(r.blob)
  return { ...base, kind: 'photo', width: r.width, height: r.height, duration: 0, file: r.blob, bitmap, video: null, thumb: await thumbnail(bitmap, bitmap.width, bitmap.height), facts: exif.info.map((i) => `${i.label} ${i.value}`).join(', '), film: exif.film }
}
/** Puts a film recipe on one photo, or takes it off. A photo that came from the Photo tab keeps the edit it has. */
export const REFERENCE = 'the reference video'
export async function dress(m: Media, look: string, grain: number, colours: Blob | null = null): Promise<Media> {
  if (m.kind !== 'photo' || m.graded) return m
  const r = [...RECIPES, ...SIMS].find((x) => x.name === look)
  const looked = look === REFERENCE && colours ? (await run<{ blob: Blob }>('match', { file: m.file, reference: colours, size: LONG })).blob : r ? (await run<{ blob: Blob }>('look', { file: m.file, config: recipeConfig(r, m.film, grain), size: LONG })).blob : null
  const bitmap = await shrink(looked ?? m.file)
  return { ...m, looked, bitmap, thumb: await thumbnail(bitmap, bitmap.width, bitmap.height) }
}
export function release(m: Media) { m.bitmap?.close(); URL.revokeObjectURL(m.thumb); if (m.video) { m.video.pause(); URL.revokeObjectURL(m.video.src); m.video.removeAttribute('src') } }

/** All media in one numbered picture, so Claude sees everything in a single look. */
export async function contactSheet(list: Media[]): Promise<Blob> {
  const cols = Math.min(6, Math.ceil(Math.sqrt(list.length * 1.4))), cell = Math.floor(1500 / cols), rows = Math.ceil(list.length / cols), c = new OffscreenCanvas(cols * cell, rows * cell), x = c.getContext('2d')!
  x.fillStyle = '#222'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'
  list.forEach((m, i) => {
    const src = m.bitmap ?? m.video!, w = m.bitmap?.width ?? m.width, h = m.bitmap?.height ?? m.height, s = Math.min((cell - 8) / w, (cell - 8) / h), X = (i % cols) * cell, Y = Math.floor(i / cols) * cell
    x.drawImage(src, X + (cell - w * s) / 2, Y + (cell - h * s) / 2, w * s, h * s)
    const z = Math.max(26, cell * 0.13); x.fillStyle = '#000'; x.fillRect(X, Y, z * 1.5, z * 1.2); x.fillStyle = '#fff'; x.font = `700 ${z}px sans-serif`; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(String(i + 1), X + z * 0.75, Y + z * 0.64)
  })
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.86 })
}
