import { maskAlpha, measure, pick, render, resize, solve, type Pic } from './engine'
import { seen } from './scene'
import type { Config, Mask } from './types'

// `full` and `preview` are what is being edited: the camera's picture, or the light from the sensor of a RAW. `view` is the unedited preview as seen on screen.
type Source = { full: Pic; preview: Pic; view: Pic }
let full: Pic | null = null, preview: Pic | null = null, view: Pic | null = null, small: Pic | null = null
let camera: Source | null = null, sensor: Source | null = null
const source = (p: Pic): Source => { const s = resize(p, 1600); return { full: p, preview: s, view: seen(s) } }
async function use(s: Source) {
  ;({ full, preview, view } = s); small = null
  return { width: full.width, height: full.height, measured: measure(view), blob: await encode(view, 'image/jpeg', 0.92) }
}
// The last sizes drawn, so a slider that moves does not shrink the photo again each time.
let sizes: { from: Pic; size: number; pic: Pic }[] = []
function sized(p: Pic, size: number) {
  const old = sizes.find((x) => x.from === p && x.size === size)
  if (old) return old.pic
  const pic = resize(p, size)
  sizes = [{ from: p, size, pic }, ...sizes.filter((x) => x.from === p)].slice(0, 3)
  return pic
}
const refs = new Map<string, Pic>()
// Photos opened lately stay decoded, so going back to one is quick. The oldest leave first once they hold too much memory.
const kept = new Map<string, { camera: Source; sensor: Source | null }>(), weight = (s: Source | null) => (s ? s.full.data.byteLength : 0)
let open = ''
function trim() {
  let sum = 0
  for (const k of kept.values()) sum += weight(k.camera) + weight(k.sensor)
  for (const [id, k] of kept) { if (sum < 700e6) break; if (id !== open) { sum -= weight(k.camera) + weight(k.sensor); kept.delete(id) } }
}

async function decode(file: Blob, long = 0): Promise<Pic> {
  const b = await createImageBitmap(file)
  if (b.width * b.height > 120e6) throw new Error('This image is too large. The limit is 120 megapixels.')
  const s = long ? Math.min(1, long / Math.max(b.width, b.height)) : 1, w = Math.max(1, Math.round(b.width * s)), h = Math.max(1, Math.round(b.height * s))
  const x = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!
  x.imageSmoothingQuality = 'high'
  x.drawImage(b, 0, 0, w, h)
  b.close()
  return x.getImageData(0, 0, w, h)
}
async function encode(p: Pic, type: string, quality: number): Promise<Blob> {
  const c = new OffscreenCanvas(p.width, p.height), x = c.getContext('2d')!
  x.putImageData(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height), 0, 0)
  if (type === 'image/jpeg') { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, p.width, p.height) }
  return c.convertToBlob({ type, quality })
}

const ops = {
  async load({ file, id }: { file: Blob; id: string }) {
    const k = kept.get(id) ?? { camera: source(await decode(file)), sensor: null }
    kept.delete(id); kept.set(id, k); open = id; trim()
    ;({ camera, sensor } = k)
    return { ...(await use(k.camera)), developed: !!k.sensor }
  },
  async raw({ data, width, height }: { data: Uint16Array; width: number; height: number }) { sensor = source({ data, width, height, scene: true }); const k = kept.get(open); if (k) k.sensor = sensor; trim(); return use(sensor) },
  async leave({ id }: { id: string }) { kept.delete(id) },
  /** A finished file for any photo of the roll: from memory if it is still there, or from its file or its developed RAW. */
  async finish({ id, file, scene, raw, config, type, quality }: { id?: string; file?: Blob; scene?: { data: Uint16Array; width: number; height: number }; raw: boolean; config: Config; type: string; quality: number }) {
    const k = id ? kept.get(id) : null, p: Pic | null | undefined = scene ? { ...scene, scene: true } : file ? await decode(file) : raw ? k?.sensor?.full : k?.camera.full
    return p ? { width: p.width, height: p.height, blob: await encode(render(p, config), type, quality) } : null
  },
  async source({ raw }: { raw: boolean }) { const s = raw ? sensor : camera; if (!s) throw new Error('That version of the photo is not loaded.'); return use(s) },
  async reference({ file, id }: { file: Blob; id: string }) {
    const p = await decode(file, 1600)
    if (Math.min(p.width, p.height) < 90) throw new Error('This picture is too small to study. Open it at full size and copy it again.')
    refs.set(id, p)
    return { width: p.width, height: p.height, measured: measure(p), blob: await encode(p, 'image/jpeg', 0.92) }
  },
  async forget({ id }: { id: string }) { refs.delete(id) },
  async render({ config, size }: { config: Config; size: number }) { return encode(render(sized(preview!, size), config), 'image/jpeg', 0.92) },
  async thumb({ config }: { config: Config }) { small ??= resize(preview!, 300); return encode(render(small, { ...config, grain: 0 }), 'image/jpeg', 0.85) },
  /** One picture that is not the open photo, with a look on it. The reel uses this. */
  async look({ file, config, size }: { file: Blob; config: Config | null; size: number }) {
    const p = await decode(file, size)
    return { width: p.width, height: p.height, blob: await encode(config ? render(p, config) : p, 'image/jpeg', 0.93) }
  },
  /** Gives one picture the colours of another, for the reel. */
  async match({ file, reference, size }: { file: Blob; reference: Blob; size: number }) {
    const p = await decode(file, size), { config } = solve(resize(p, 900), await decode(reference, 900))
    return { width: p.width, height: p.height, blob: await encode(render(p, { ...config, grain: 0 }), 'image/jpeg', 0.93) }
  },
  async mask({ mask }: { mask: Mask }) {
    const s = resize(view!, 900), a = maskAlpha(s, mask), d = new ImageData(s.width, s.height)
    for (let i = 0, q = 0; i < a.length; i++, q += 4) { d.data[q] = 255; d.data[q + 1] = 70; d.data[q + 2] = 60; d.data[q + 3] = a[i] * 150 }
    return createImageBitmap(d)
  },
  async pick({ x, y }: { x: number; y: number }) { return pick(view!, x, y) },
  async solve({ id, transfer, extras, ignore }: { id: string; transfer?: object; extras?: object; ignore?: string[] }) { return solve(preview!, refs.get(id)!, transfer, extras, ignore) },
  async export({ config, type, quality }: { config: Config; type: string; quality: number }) { return encode(render(full!, config), type, quality) },
}

self.onmessage = async (e: MessageEvent) => {
  const { n, op, args } = e.data
  try { self.postMessage({ n, ok: await ops[op as keyof typeof ops](args) }) } catch (err) {
    const m = (err as Error).name === 'InvalidStateError' ? 'This file could not be opened as an image. It may be damaged.' : (err as Error).message
    self.postMessage({ n, error: m || 'Something went wrong while processing the picture.' })
  }
}
