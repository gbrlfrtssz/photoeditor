/* Paints what a photo never showed: the part behind something. MI-GAN (Picsart AI Research, MIT). */
import { fill } from '../motion/engine'
import { infer } from './net'

const N = 512
type Ctx = OffscreenCanvasRenderingContext2D
const canvas = (w: number, h: number): [OffscreenCanvas, Ctx] => { const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; return [c, x] }

/** One pass over a 512 x 512 picture. `hole` is 1 where something has to be invented. */
async function pass(px: ImageData, hole: Float32Array): Promise<ImageData> {
  const n = N * N, x = new Float32Array(4 * n), d = px.data
  for (let i = 0; i < n; i++) { const keep = 1 - hole[i]; x[i] = 0.5 - hole[i]; for (let k = 0; k < 3; k++) x[(k + 1) * n + i] = (d[i * 4 + k] / 127.5 - 1) * keep }
  const [y] = await infer('fill', { 0: [x, [1, 4, N, N]] }), out = new ImageData(N, N)
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) out.data[i * 4 + k] = hole[i] ? y[k * n + i] * 127.5 + 127.5 : d[i * 4 + k]; out.data[i * 4 + 3] = 255 }
  return out
}

/**
 * `seen` marks what a camera move can uncover; `low` is how far away the background is there. Edges are handled in up to
 * three groups by that distance, and for each group everything nearer is taken out first. So the saucer goes on behind the
 * cup, and the table goes on behind the saucer, and no colour of the thing in front leaks into what is behind it.
 */
export async function fillBehind(img: ImageData, plain: ImageData, depth: Float32Array, low: Float32Array, seen: Float32Array): Promise<ImageData> {
  const { width: w, height: h } = img, n = w * h, side = Math.min(w, h), out = new ImageData(new Uint8ClampedArray(plain.data), w, h), weight = new Float32Array(n), sum = new Float32Array(n * 3)
  const at: number[] = []
  for (let i = 0; i < n; i++) if (seen[i] > 0) at.push(i)
  if (!at.length) return out
  const far = at.map((i) => low[i]).sort((a, b) => a - b), q = (p: number) => far[Math.min(far.length - 1, Math.floor(p * far.length))]
  let c = [q(0.1), q(0.5), q(0.9)]
  for (let r = 0; r < 12; r++) { const t = c.map(() => [0, 0]); for (let k = 0; k < far.length; k += 7) { const g = nearest(c, far[k]); t[g][0] += far[k]; t[g][1]++ } c = c.map((v, k) => (t[k][1] ? t[k][0] / t[k][1] : v)) }
  c = c.filter((v, k) => !k || v - c[k - 1] > 0.09)
  const group = new Int8Array(n).fill(-1); for (const i of at) group[i] = nearest(c, low[i])
  const [full, fx] = canvas(w, h), [, sx] = canvas(N, N)
  const tiles = Math.max(1, Math.ceil((Math.max(w, h) / side - 0.1) / 0.8)), f = side / N
  for (let g = 0; g < c.length; g++) {
    const behind = spread(group, g, low, w, h, w + h), own = at.filter((i) => group[i] === g)
    // Inside the thing in front the network gets a blurred background as a hint. With one big hole it invents objects.
    const known = new Float32Array(n), put = new ImageData(new Uint8ClampedArray(img.data), w, h)
    let some = false
    for (let i = 0; i < n; i++) if (!(seen[i] > 0 || depth[i] > behind[i] + 0.06)) { known[i] = 1; some = true }
    if (some) { const src = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) src[i] = img.data[i]; const soft = fill(src, known, w, h, 4) as Float32Array; for (let i = 0; i < n; i++) if (!known[i]) for (let k = 0; k < 3; k++) put.data[i * 4 + k] = soft[i * 4 + k] }
    fx.putImageData(put, 0, 0)
    for (let t = 0; t < tiles; t++) {
      const off = tiles > 1 ? Math.round((t * (Math.max(w, h) - side)) / (tiles - 1)) : 0, tx = w > h ? off : 0, ty = w > h ? 0 : off, hole = new Float32Array(N * N)
      let any = false
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { // any marked pixel counts
        const y1 = Math.max(Math.floor(y * f) + 1, Math.ceil((y + 1) * f)), x1 = Math.max(Math.floor(x * f) + 1, Math.ceil((x + 1) * f))
        for (let j = Math.floor(y * f); j < y1; j++) for (let i = Math.floor(x * f); i < x1; i++) { const o = Math.min(h - 1, ty + j) * w + Math.min(w - 1, tx + i); if (group[o] === g) { hole[y * N + x] = 1; any = true } }
      }
      if (!any) continue
      sx.drawImage(full, tx, ty, side, side, 0, 0, N, N)
      const r = (await pass(sx.getImageData(0, 0, N, N), hole)).data
      for (const i of own) {
        const x = (i % w) - tx, y = Math.floor(i / w) - ty
        if (x < 0 || y < 0 || x >= side || y >= side) continue
        const p = w > h ? x : y, edge = Math.max(0.01, Math.min(1, off > 0 ? p / 60 : 1, off + side < Math.max(w, h) ? (side - p) / 60 : 1)) // squares fade into each other
        const u = Math.max(0, Math.min(N - 1.001, (x + 0.5) / f - 0.5)), v = Math.max(0, Math.min(N - 1.001, (y + 0.5) / f - 0.5)), a = u | 0, b = v | 0, fu = u - a, fv = v - b, o = (b * N + a) * 4
        for (let k = 0; k < 3; k++) sum[i * 3 + k] += edge * ((r[o + k] * (1 - fu) + r[o + 4 + k] * fu) * (1 - fv) + (r[o + N * 4 + k] * (1 - fu) + r[o + N * 4 + 4 + k] * fu) * fv)
        weight[i] += edge
      }
    }
  }
  for (const i of at) if (weight[i]) for (let k = 0; k < 3; k++) out.data[i * 4 + k] = sum[i * 3 + k] / weight[i]
  return out
}
const nearest = (c: number[], v: number) => c.reduce((b, x, k) => (Math.abs(x - v) < Math.abs(c[b] - v) ? k : b), 0)
/** For every pixel within `r` steps of a group: how far away the background is at the nearest pixel of that group. 9 elsewhere. */
function spread(group: Int8Array, g: number, low: Float32Array, w: number, h: number, r: number) {
  const n = w * h, d = new Int32Array(n), q = new Int32Array(n), v = new Float32Array(n).fill(9)
  let a = 0, z = 0
  for (let i = 0; i < n; i++) if (group[i] === g) { d[i] = 1; v[i] = low[i]; q[z++] = i }
  while (a < z) { const i = q[a++], x = i % w; if (d[i] > r) continue; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !d[j]) { d[j] = d[i] + 1; v[j] = v[i]; q[z++] = j } }
  return v
}
