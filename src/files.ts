/* Files the browser cannot open by itself: HEIC, and RAW from any camera. Each one becomes a JPEG with its camera data in it, which is what the rest of the page works with. */
import { script } from './ai/net'
import { isRaf, rafJpeg, readTags, segmentOf, withExif, type Tags } from './exif'

const RAWS = ['raf', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'sr2', 'srf', 'dng', 'orf', 'rw2', 'pef', 'srw', 'raw', 'rwl', '3fr', 'fff', 'iiq', 'erf', 'mrw', 'mos', 'dcr', 'kdc'], ending = (f: File) => /\.([a-z0-9]+)$/i.exec(f.name)?.[1].toLowerCase() ?? ''
const TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const isRaw = (f: File) => RAWS.includes(ending(f))
export const isHeic = (f: File) => /^hei[cf]$/.test(ending(f)) || /^image\/hei[cf]/.test(f.type)
export const opens = (f: File) => TYPES.includes(f.type) || isRaw(f) || isHeic(f)
export const ACCEPT = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', ...RAWS.flatMap((x) => [`.${x}`, `.${x.toUpperCase()}`])].join(',')

type Heif = { HeifDecoder: new () => { decode: (b: Uint8Array) => { get_width: () => number; get_height: () => number; display: (d: ImageData, done: (d: ImageData | null) => void) => void }[] } }
let heif: Promise<Heif> | null = null
const loadHeif = () => (heif ??= script('./heic.js').then(() => (window as unknown as { libheif: () => Heif | Promise<Heif> }).libheif()).catch((e) => { heif = null; throw e }))
const jpegFrom = async (src: CanvasImageSource, w: number, h: number) => { const c = new OffscreenCanvas(w, h); c.getContext('2d')!.drawImage(src, 0, 0); return c.convertToBlob({ type: 'image/jpeg', quality: 0.97 }) }

/** The camera data of a HEIC lies in it as one block that starts with "Exif". */
function heicTags(b: Uint8Array): Tags { for (let i = 0; i < Math.min(b.length - 16, 4e6); i++) if (b[i] === 0x45 && b[i + 1] === 0x78 && b[i + 2] === 0x69 && b[i + 3] === 0x66 && !b[i + 4] && !b[i + 5] && (b[i + 6] === 0x49 || b[i + 6] === 0x4d) && b[i + 6] === b[i + 7]) return readTags(b, i + 6); return {} }
/** Turned into a JPEG once, when it is added. */
export async function openHeic(file: File): Promise<File> {
  const bytes = new Uint8Array(await file.arrayBuffer()), make = async (): Promise<Blob> => {
    try { const b = await createImageBitmap(file); return await jpegFrom(b, b.width, b.height) } catch { /* only Safari opens these by itself */ }
    let lib: Heif
    try { lib = await loadHeif() } catch { throw new Error('The HEIC decoder did not load. Try again, or save the photo as a JPG.') }
    const im = new lib.HeifDecoder().decode(bytes)[0]
    if (!im) throw new Error('This HEIC file could not be opened. It may be damaged.')
    const w = im.get_width(), h = im.get_height(), d = await new Promise<ImageData>((yes, no) => im.display(new ImageData(w, h), (r) => (r ? yes(r) : no(new Error('This HEIC file could not be opened. It may be damaged.'))))), c = new OffscreenCanvas(w, h)
    c.getContext('2d')!.putImageData(d, 0, 0)
    return c.convertToBlob({ type: 'image/jpeg', quality: 0.97 })
  }
  return new File([withExif(await make(), segmentOf(heicTags(bytes)))], file.name, { type: 'image/jpeg' })
}

/** The largest JPEG inside a RAW: the picture the camera made. */
function largest(b: Uint8Array) {
  let best = { at: 0, end: 0, area: 0 }
  for (let i = b.indexOf(0xff); i >= 0 && i < b.length - 12; i = b.indexOf(0xff, i + 1)) {
    if (b[i + 1] !== 0xd8 || b[i + 2] !== 0xff) continue
    let p = i + 2, area = 0
    while (p < b.length - 10 && b[p] === 0xff) {
      const m = b[p + 1], size = (b[p + 2] << 8) | b[p + 3]
      if (m === 0xc0 || m === 0xc1 || m === 0xc2) { if (b[p + 4] === 8 && b[p + 9] === 3) area = ((b[p + 5] << 8) | b[p + 6]) * ((b[p + 7] << 8) | b[p + 8]) } else if (m === 0xc3) break
      if (m === 0xda || size < 2) break
      p += 2 + size
    }
    if (area <= best.area || b[p + 1] !== 0xda) continue
    let e = p + 2
    do { e = b.indexOf(0xff, e + 1) } while (e >= 0 && b[e + 1] !== 0xd9)
    if (e > 0) best = { at: i, end: e + 2, area }
  }
  return best
}
function rawTags(b: Uint8Array): Tags {
  if ((b[0] === 0x49 || b[0] === 0x4d) && b[0] === b[1]) return readTags(b, 0)
  const out: Tags = {} // CR3 keeps the same lists in two boxes
  for (const name of ['CMT1', 'CMT2']) { const n = [...name].map((c) => c.charCodeAt(0)); for (let i = 4; i < Math.min(b.length, 2e6); i++) if (n.every((v, k) => b[i + k] === v)) { Object.assign(out, readTags(b, i + 4)); break } }
  return out
}
const ready = new WeakMap<Blob, Promise<Blob>>()
/** The picture to start from: the photo itself, or the JPEG a RAW carries. It is upright, with its camera data. */
export function pictureOf(file: File): Promise<Blob> {
  if (!isRaw(file)) return Promise.resolve(file)
  let p = ready.get(file)
  if (!p) ready.set(file, (p = isRaf(file) ? rafJpeg(file) : inside(file)))
  return p
}
async function inside(file: File): Promise<Blob> {
  const b = new Uint8Array(await file.arrayBuffer()), at = largest(b)
  if (at.area < 120000) throw new Error('This RAW has no picture inside that this page can read. Save it as a DNG or JPG with your camera\'s software.')
  const jpeg = new Blob([b.slice(at.at, at.end)], { type: 'image/jpeg' }), own = await tagsIn(jpeg), tags = { ...own, ...rawTags(b) }, turn = (own[0x112] as number) || 0, want = turn ? 1 : Number(tags[0x112]) || 1
  let pic: Blob = jpeg
  if (turn > 1 || want > 1) {
    const i = await createImageBitmap(jpeg), side = want >= 5, w = side ? i.height : i.width, h = side ? i.width : i.height, c = new OffscreenCanvas(w, h), x = c.getContext('2d')!
    if (want === 3) x.setTransform(-1, 0, 0, -1, w, h); else if (want === 6) x.setTransform(0, 1, -1, 0, w, 0); else if (want === 8) x.setTransform(0, -1, 1, 0, 0, h)
    x.drawImage(i, 0, 0); i.close(); pic = await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 })
  }
  return withExif(pic, segmentOf(tags))
}
async function tagsIn(jpeg: Blob): Promise<Tags> { const b = new Uint8Array(await jpeg.slice(0, 131072).arrayBuffer()); for (let p = 2; p < b.length - 12 && b[p] === 0xff && b[p + 1] !== 0xda; p += 2 + ((b[p + 2] << 8) | b[p + 3])) if (b[p + 1] === 0xe1 && b[p + 4] === 0x45 && b[p + 5] === 0x78) return readTags(b, p + 10); return {} }
