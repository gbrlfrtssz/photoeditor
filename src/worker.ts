import { neutral } from './config'
import { cube, maskAlpha, measure, pick, render, resize, solve, type Pic, table } from './engine'
import { seen, unTone } from './scene'
import type { Kind, Patch } from './erase'
import type { Geo, Mode } from './geo'
import type { Config, Mask } from './types'

// `full` and `preview` are what is being edited: the camera's picture, or the light from the sensor of a RAW. `view` is the unedited preview as seen on screen.
type Source = { full: Pic; preview: Pic; view: Pic; patched?: Patch[]; under?: { x: number; y: number; w: number; h: number; data: Uint8ClampedArray | Uint16Array }[] }
type Wanted = Partial<Record<Kind, Patch[]>>
let full: Pic | null = null, preview: Pic | null = null, view: Pic | null = null, small: Pic | null = null
let camera: Source | null = null, sensor: Source | null = null
const source = (p: Pic): Source => { const s = resize(p, 1600); return { full: p, preview: s, view: seen(s) } }
/** Lays patches on a picture, in place, and returns what was under them. */
function lay(p: Pic, list: Patch[]) {
  const back = p.scene ? unTone() : null, out: NonNullable<Source['under']> = []
  for (const s of list) {
    const kx = p.width / s.W, ky = p.height / s.H, X = Math.max(0, Math.round(s.x * kx)), Y = Math.max(0, Math.round(s.y * ky)), w = Math.min(p.width - X, Math.round(s.side * kx)), h = Math.min(p.height - Y, Math.round(s.side * ky)), n = Math.round(Math.sqrt(s.px.length / 4)), was = p.scene ? new Uint16Array(w * h * 4) : new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) {
      const row = ((y + Y) * p.width + X) * 4, fy = Math.max(0, Math.min(n - 1.001, ((y + 0.5) * n) / h - 0.5)), b = fy | 0, v = fy - b
      was.set(p.data.subarray(row, row + w * 4), y * w * 4)
      for (let x = 0; x < w; x++) {
        const fx = Math.max(0, Math.min(n - 1.001, ((x + 0.5) * n) / w - 0.5)), a = fx | 0, u = fx - a, o = (b * n + a) * 4, q = row + x * 4, m = (k: number) => (s.px[o + k] * (1 - u) + s.px[o + 4 + k] * u) * (1 - v) + (s.px[o + n * 4 + k] * (1 - u) + s.px[o + n * 4 + 4 + k] * u) * v
        const alpha = m(3) / 255
        if (alpha < 0.004) continue
        for (let k = 0; k < 3; k++) { let c = m(k); if (back) { const i = Math.min(254, c | 0); c = back[i] + (back[i + 1] - back[i]) * (c - i) } p.data[q + k] = p.data[q + k] * (1 - alpha) + c * alpha }
      }
    }
    out.push({ x: X, y: Y, w, h, data: was })
  }
  return out
}
/** Makes a source show exactly these patches. */
function patch(s: Source, list: Patch[] = []) {
  const now = s.patched ?? []
  if (now.length === list.length && now.every((p, i) => p.x === list[i].x && p.y === list[i].y && p.side === list[i].side && p.px[2048] === list[i].px[2048] && p.px.length === list[i].px.length && p.px.every((v, k) => k % 997 || v === list[i].px[k]))) return
  for (const u of [...(s.under ?? [])].reverse()) for (let y = 0; y < u.h; y++) s.full.data.set(u.data.subarray(y * u.w * 4, (y + 1) * u.w * 4), ((y + u.y) * s.full.width + u.x) * 4)
  s.under = lay(s.full, list); s.patched = list
  // A new picture for every change, because the ones already drawn are remembered by picture.
  const fresh = (p: Pic): Pic => ({ data: p.data, width: p.width, height: p.height, scene: p.scene }), p = resize((s.full = fresh(s.full)), 1600); s.preview = p === s.full ? fresh(p) : p; s.view = seen(s.preview)
}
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
const kept = new Map<string, { camera: Source; sensor: Source | null; want: Wanted }>(), weight = (s: Source | null) => (s ? s.full.data.byteLength : 0)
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
  async load({ file, id, spots = {} }: { file: Blob; id: string; spots?: Wanted }) {
    const k = kept.get(id) ?? { camera: source(await decode(file)), sensor: null, want: spots }
    k.want = spots; patch(k.camera, spots.jpeg); if (k.sensor) patch(k.sensor, spots.raw)
    kept.delete(id); kept.set(id, k); open = id; trim()
    ;({ camera, sensor } = k)
    return { ...(await use(k.camera)), developed: !!k.sensor }
  },
  async raw({ data, width, height }: { data: Uint16Array; width: number; height: number }) { sensor = source({ data, width, height, scene: true }); const k = kept.get(open); if (k) { k.sensor = sensor; patch(sensor, k.want.raw) } trim(); return use(sensor) },
  /** The patches on the open photo. */
  async spots({ kind, spots }: { kind: Kind; spots: Patch[] }) { const k = kept.get(open)!, s = kind === 'raw' ? k.sensor : k.camera; if (!s) throw new Error('That version of the photo is not loaded.'); k.want = { ...k.want, [kind]: spots }; patch(s, spots); return use(s) },
  /** A square of the open photo as it looks before any edit. */
  async region({ kind, x, y, side, n, spots }: { kind: Kind; x: number; y: number; side: number; n: number; spots: Patch[] }) {
    const k = kept.get(open)!, s = kind === 'raw' ? k.sensor : k.camera
    if (!s) throw new Error('That version of the photo is not loaded.')
    patch(s, spots)
    const p = s.full, d = p.scene ? new Uint16Array(side * side * 4) : new Uint8ClampedArray(side * side * 4)
    for (let j = 0; j < side; j++) d.set(p.data.subarray(((j + y) * p.width + x) * 4, ((j + y) * p.width + x + side) * 4), j * side * 4)
    const q = seen(resize({ data: d, width: side, height: side, scene: p.scene }, n)), c = new OffscreenCanvas(q.width, q.height), o = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!
    c.getContext('2d')!.putImageData(new ImageData(q.data as Uint8ClampedArray<ArrayBuffer>, q.width, q.height), 0, 0)
    o.imageSmoothingQuality = 'high'; o.drawImage(c, 0, 0, n, n)
    return o.getImageData(0, 0, n, n)
  },
  async cube({ config, name }: { config: Config; name: string }) { return cube(config, name) },
  async table({ config }: { config: Config }) { return table(config) },
  async leave({ id }: { id: string }) { kept.delete(id) },
  /** A finished file for any photo of the roll: from memory if it is still there, or from its file or its developed RAW. */
  async finish({ id, file, scene, raw, config, type, quality, geo, spots = [] }: { geo?: Geo; spots?: Patch[]; id?: string; file?: Blob; scene?: { data: Uint16Array; width: number; height: number }; raw: boolean; config: Config; type: string; quality: number }) {
    const k = id ? kept.get(id) : null, p: Pic | null | undefined = scene ? { ...scene, scene: true } : file ? await decode(file) : raw ? k?.sensor?.full : k?.camera.full
    if (!p) return null
    if (scene || file) lay(p, spots)
    const out = render(p, config, geo, 'crop', true)
    return { width: out.width, height: out.height, blob: await encode(out, type, quality) }
  },
  async source({ raw }: { raw: boolean }) { const s = raw ? sensor : camera; if (!s) throw new Error('That version of the photo is not loaded.'); return use(s) },
  async reference({ file, id }: { file: Blob; id: string }) {
    const p = await decode(file, 1600)
    if (Math.min(p.width, p.height) < 90) throw new Error('This picture is too small to study. Open it at full size and copy it again.')
    refs.set(id, p)
    return { width: p.width, height: p.height, measured: measure(p), blob: await encode(p, 'image/jpeg', 0.92) }
  },
  async forget({ id }: { id: string }) { refs.delete(id) },
  async render({ config, size, geo, mode }: { config: Config; size: number; geo?: Geo; mode?: Mode }) { return encode(render(sized(preview!, size), config, geo, mode), 'image/jpeg', 0.92) },
  async thumb({ config }: { config: Config }) { small ??= resize(preview!, 300); return encode(render(small, { ...config, grain: 0 }), 'image/jpeg', 0.85) },
  /** One picture that is not the open photo, with a look on it. The reel uses this. */
  async look({ file, config, size, geo }: { file: Blob; config: Config | null; size: number; geo?: Geo }) {
    const q = await decode(file, size), p = config || geo ? render(q, config ?? neutral(), geo) : q
    return { width: p.width, height: p.height, blob: await encode(p, 'image/jpeg', 0.93) }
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
  async export({ config, type, quality, geo }: { config: Config; type: string; quality: number; geo?: Geo }) { return encode(render(full!, config, geo, 'crop', true), type, quality) },
}

self.onmessage = async (e: MessageEvent) => {
  const { n, op, args } = e.data
  try { self.postMessage({ n, ok: await ops[op as keyof typeof ops](args) }) } catch (err) {
    const m = (err as Error).name === 'InvalidStateError' ? 'This file could not be opened as an image. It may be damaged.' : (err as Error).message
    self.postMessage({ n, error: m || 'Something went wrong while processing the picture.' })
  }
}
