/* Decodes one RAW from its sensor data, then ends. It runs apart from the photo engine, so the camera JPEG stays editable meanwhile
   and closing this worker gives all the decoder's memory back at once. */
import init from './vendor/libraw'
import { baseTone, SCENE_WHITE } from './scene'

const send = (m: object, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t)
// Camera colour towards Provia: a softened version of the fit to the colour chart. Rows add up to 1, so greys stay grey.
const M = [1.12, -0.2, 0.08, 0.01, 0.91, 0.08, 0.03, -0.05, 1.02]
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const KNEE = 0.35, FULL = 2 // the camera's own curve reaches white at twice the light of a normal white

/** Where the sensor clips is where the picture should turn white. Extra range (DR200, DR400) is folded into the highlights like the camera does. */
function fold(clip: number) {
  const k = Math.log(FULL / KNEE) / Math.log(clip / KNEE), mid = 0.5 * Math.log(clip / KNEE)
  return (t: number) => {
    if (t <= KNEE) return t
    const u = Math.log(t / KNEE), s = Math.min(1, u / mid) // eases in, so there is no visible corner in the tones
    return KNEE * Math.exp(u * (1 + (k - 1) * s * (2 - s)))
  }
}

/** Crop written by the camera: what its JPEG shows, without the sensor's border. */
function cameraCrop(raf: DataView) {
  const at = raf.getUint32(92), n = raf.getUint32(at), out: Record<number, [number, number]> = {}
  for (let i = 0, p = at + 4; i < n && p + 8 <= raf.byteLength; i++) { const tag = raf.getUint16(p), size = raf.getUint16(p + 2); if (size >= 4) out[tag] = [raf.getUint16(p + 4), raf.getUint16(p + 6)]; p += 4 + size }
  return out[0x110] && out[0x111] ? { top: out[0x110][0], left: out[0x110][1], height: out[0x111][0], width: out[0x111][1] } : null
}

async function decode(file: Blob, jpeg: Blob, wasm: ArrayBuffer) {
  let compiled: WebAssembly.Module
  try { compiled = await WebAssembly.compile(wasm) } catch (e) { throw new Error(/polic|unsafe-eval|disallowed/i.test((e as Error).message) ? 'this page is not allowed to run the RAW decoder' : 'the RAW decoder did not load') }
  const lib = await new Promise<Awaited<ReturnType<typeof init>>>((yes, no) => {
    init({ print: () => {}, printErr: () => {}, instantiateWasm: (imports, done) => { WebAssembly.instantiate(compiled, imports).then(done, no); return {} } }).then(yes, no)
  })
  const bytes = new Uint8Array(await file.arrayBuffer()), crop = new TextDecoder().decode(bytes.subarray(0, 15)) === 'FUJIFILMCCD-RAW' ? cameraCrop(new DataView(bytes.buffer)) : null, raw = new lib.LibRaw()
  send({ step: 'Developing the sensor data…' })
  // Camera white balance, sRGB primaries, 16 bit, no automatic brightening, single-pass X-Trans interpolation, clipped highlights blended to neutral.
  raw.open(bytes, { useCameraWb: true, outputColor: 1, outputBps: 16, noAutoBright: true, userQual: 2, highlight: 2 })
  const info = raw.metadata(true), im = raw.imageData()
  if (!im || im.bits !== 16 || im.colors !== 3 || !im.data.length) throw new Error('the sensor data could not be read')
  send({ step: 'Matching the brightness of the camera JPEG…' })
  const { width: W, height: H, data: s } = im, cam = info.color_data?.cam_mul.slice(0, 3) ?? [], clip0 = cam.every((v) => v > 0) && cam.length === 3 ? Math.min(...cam) / Math.max(...cam) : 0.5

  const pic = await createImageBitmap(jpeg), aspect = pic.width / pic.height
  let x0 = 0, y0 = 0, w = W, h = H
  if (crop) {
    const turned = info.flip === 5 || info.flip === 6, fw = turned ? H : W, fh = turned ? W : H, top = crop.top - info.top_margin, left = crop.left - info.left_margin, right = fw - left - crop.width, bottom = fh - top - crop.height
    if (Math.min(top, left, right, bottom) >= 0) {
      ;[x0, y0] = info.flip === 3 ? [right, bottom] : info.flip === 6 ? [bottom, left] : info.flip === 5 ? [top, right] : [left, top]
      ;[w, h] = turned ? [crop.height, crop.width] : [crop.width, crop.height]
    }
  }
  if (Math.abs(w / h / aspect - 1) > 0.01) { // shot in 16:9 or 1:1: keep that frame
    const nw = Math.min(w, Math.round(h * aspect)), nh = Math.min(h, Math.round(w / aspect))
    x0 += (w - nw) >> 1; y0 += (h - nh) >> 1; w = nw; h = nh
  }

  const linear = Float32Array.from({ length: 65536 }, (_, i) => { const v = i / 65535; return v < 0.0812429 ? v / 4.5 : ((v + 0.0992968) / 1.0992968) ** (1 / 0.45) }) // LibRaw writes BT.709 encoded values
  // Brightness: compare the spread of tones in both pictures on the same coarse grid.
  const cw = 96, ch = Math.max(8, Math.round((96 * h) / w)), x = new OffscreenCanvas(cw, ch).getContext('2d', { willReadFrequently: true })!
  x.imageSmoothingQuality = 'high'; x.drawImage(pic, 0, 0, cw, ch); pic.close()
  const j = x.getImageData(0, 0, cw, ch).data, theirs: number[] = [], ours: number[] = []
  for (let i = 0; i < j.length; i += 4) theirs.push(lum(j[i], j[i + 1], j[i + 2]) / 255)
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    const xa = x0 + Math.floor((cx * w) / cw), xb = x0 + Math.floor(((cx + 1) * w) / cw), ya = y0 + Math.floor((cy * h) / ch), yb = y0 + Math.floor(((cy + 1) * h) / ch)
    let t = 0, n = 0
    for (let yy = ya; yy < yb; yy += 4) for (let xx = xa; xx < xb; xx += 4) { const q = (yy * W + xx) * 3; t += lum(linear[s[q]], linear[s[q + 1]], linear[s[q + 2]]); n++ }
    ours.push(t / Math.max(n, 1))
  }
  theirs.sort((a, b) => a - b); ours.sort((a, b) => a - b)
  const at = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((q) => Math.floor(q * (ours.length - 1)))
  let gain = 2.5, best = Infinity
  for (let e = -1.5; e <= 7; e += 0.02) {
    const g = 2 ** e, f = fold(Math.min(24, Math.max(1.1, g * clip0)))
    let d = Math.abs(e - 1.4) * 1e-3
    for (const i of at) d += (i === at[3] ? 3 : 1) * Math.abs(baseTone(f(ours[i] * g) ** (1 / 2.2)) - theirs[i])
    if (d < best) { best = d; gain = g }
  }

  const f = fold(Math.min(24, Math.max(1.1, gain * clip0))), K = 65535 / Math.sqrt(gain * 1.3)
  const encode = Uint16Array.from({ length: 65536 }, (_, i) => Math.min(65535, Math.round(f((i / K) ** 2) ** (1 / 2.2) * SCENE_WHITE)))
  const out = new Uint16Array(w * h * 4), m = M.map((v) => v * gain)
  for (let y = 0, o = 0; y < h; y++) for (let q = ((y + y0) * W + x0) * 3, end = q + w * 3; q < end; q += 3, o += 4) {
    const r = linear[s[q]], g = linear[s[q + 1]], b = linear[s[q + 2]], R = m[0] * r + m[1] * g + m[2] * b, G = m[3] * r + m[4] * g + m[5] * b, B = m[6] * r + m[7] * g + m[8] * b
    out[o] = encode[R > 0 ? Math.min(65535, Math.sqrt(R) * K) | 0 : 0]; out[o + 1] = encode[G > 0 ? Math.min(65535, Math.sqrt(G) * K) | 0 : 0]; out[o + 2] = encode[B > 0 ? Math.min(65535, Math.sqrt(B) * K) | 0 : 0]; out[o + 3] = 65535
  }
  return { data: out, width: w, height: h, gain, clip: gain * clip0 }
}

self.onmessage = async (e: MessageEvent) => {
  try { const r = await decode(e.data.file, e.data.jpeg, e.data.wasm); send({ ok: r }, [r.data.buffer]) } catch (err) {
    const x = err as Error, full = x instanceof RangeError || /memory|allocation/i.test(String(x?.message))
    send({ error: full ? 'the browser ran out of memory' : x instanceof Error && !(x instanceof WebAssembly.RuntimeError) ? x.message : 'the sensor data could not be read' })
  }
}
