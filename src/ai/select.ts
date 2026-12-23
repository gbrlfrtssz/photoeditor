/* Selects the thing under a click, a stroke or a box, and returns its outline. MobileSAM (Apache 2.0). */
import type { Point } from '../types'
import { infer, load } from './net'

const N = 1024, M = 256, G = 768
interface Seen { e: Float32Array; w: number; h: number; guide: Float32Array; gw: number; gh: number }
let last: Promise<Seen> | null = null, lastKey = ''
/** Looking at the photo takes a moment, once; every selection after that is quick. */
export function look(key: string, blob: () => Promise<Blob>): Promise<Seen> {
  if (last && key === lastKey) return last
  lastKey = key
  const p = (last = (async () => {
    load('cut').catch(() => {})
    const b = await createImageBitmap(await blob()), s = N / Math.max(b.width, b.height), w = Math.round(b.width * s), h = Math.round(b.height * s), c = new OffscreenCanvas(w, h), x = c.getContext('2d')!
    x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, w, h); b.close()
    const d = x.getImageData(0, 0, w, h).data, t = new Float32Array(3 * N * N), mean = [123.675, 116.28, 103.53], std = [58.395, 57.12, 57.375]
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let k = 0; k < 3; k++) t[k * N * N + j * N + i] = (d[(j * w + i) * 4 + k] - mean[k]) / std[k]
    const [e] = await infer('see', { 0: [t, [1, 3, N, N]] })
    const gw = Math.round((w * G) / N), gh = Math.round((h * G) / N), c2 = new OffscreenCanvas(gw, gh), x2 = c2.getContext('2d')!; x2.imageSmoothingQuality = 'high'; x2.drawImage(c, 0, 0, gw, gh)
    const p2 = x2.getImageData(0, 0, gw, gh).data, guide = new Float32Array(gw * gh); for (let i = 0; i < guide.length; i++) guide[i] = (p2[i * 4] * 0.3 + p2[i * 4 + 1] * 0.59 + p2[i * 4 + 2] * 0.11) / 255
    return { e, w, h, guide, gw, gh }
  })())
  p.catch(() => { if (last === p) { last = null; lastKey = '' } })
  return p
}
export interface Prompt { points: Point[]; box?: [Point, Point] }
/** Outlines from the smallest reading of the click to the largest, and which one is the likeliest whole thing. */
export async function select(v: Seen, p: Prompt): Promise<{ levels: Point[][][]; best: number }> {
  const c: number[] = [], l: number[] = [], put = ([x, y]: Point, label: number) => { c.push(x * v.w, y * v.h); l.push(label) }
  p.points.forEach((q) => put(q, 1))
  if (p.box) { put(p.box[0], 2); put(p.box[1], 3) } else put([0, 0], -1)
  const [masks, scores] = await infer('cut', { e: [v.e.slice(), [1, 256, 64, 64]], c: [Float32Array.from(c), [1, l.length, 2]], l: [Float32Array.from(l), [1, l.length]], m: [new Float32Array(M * M), [1, 1, M, M]], h: [new Float32Array(1), [1]] })
  const w = v.gw, h = v.gh, k = M / G, at = p.points.length ? p.points : [[(p.box![0][0] + p.box![1][0]) / 2, (p.box![0][1] + p.box![1][1]) / 2] as Point]
  // With a box or many points one answer is meant; a single click can mean a part or the whole thing.
  const single = !!p.box || p.points.length > 3, all = (single ? [0, 1, 2, 3] : [1, 2, 3]).map((i) => {
    const g = follow(v, (x, y) => { const u = Math.max(0, (x + 0.5) * k - 0.5), t = Math.max(0, (y + 0.5) * k - 0.5), a = u | 0, b = t | 0, c = Math.min(M - 1, a + 1), d = Math.min(M - 1, b + 1), o = i * M * M, fu = u - a, ft = t - b; return (masks[o + b * M + a] * (1 - fu) + masks[o + b * M + c] * fu) * (1 - ft) + (masks[o + d * M + a] * (1 - fu) + masks[o + d * M + c] * fu) * ft })
    const area = keep(g, w, h, at, !!p.box)
    return { g, area, score: scores[i], hit: p.points.filter(([a, b]) => g[Math.min(h - 1, Math.floor(b * h)) * w + Math.min(w - 1, Math.floor(a * w))] > 0).length }
  }).filter((x) => x.area > 100)
  if (!all.length) return { levels: [], best: 0 }
  if (single) { const top = all.reduce((a, b) => (b.score + b.hit * 0.1 > a.score + a.hit * 0.1 ? b : a)); return { levels: [outline(top.g, w, h)], best: 0 } }
  all.sort((a, b) => a.area - b.area)
  const list = all.filter((x, i) => !i || x.area > all[i - 1].area * 1.15), high = Math.max(...list.map((x) => x.score))
  let best = 0
  list.forEach((x, i) => { if (x.score > high - 0.12 && x.area < w * h * 0.8) best = i })
  return { levels: list.map((x) => outline(x.g, w, h)), best }
}
/** The network answers on a coarse grid. A guided filter (He et al.) moves its edge onto the edge in the photo. */
function follow({ guide: I, gw: w, gh: h }: Seen, logit: (x: number, y: number) => number) {
  const n = w * h, p = new Float32Array(n), R = 6, eps = 4e-4
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p[y * w + x] = 1 / (1 + Math.exp(-1.5 * logit(x, y)))
  const mean = (a: Float32Array) => {
    const t = new Float32Array(n), o = new Float32Array(n)
    for (let y = 0; y < h; y++) { let s = 0, c = 0; for (let x = -R; x < w; x++) { if (x + R < w) { s += a[y * w + x + R]; c++ } if (x - R - 1 >= 0) { s -= a[y * w + x - R - 1]; c-- } if (x >= 0) t[y * w + x] = s / c } }
    for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let y = -R; y < h; y++) { if (y + R < h) { s += t[(y + R) * w + x]; c++ } if (y - R - 1 >= 0) { s -= t[(y - R - 1) * w + x]; c-- } if (y >= 0) o[y * w + x] = s / c } }
    return o
  }
  const mul = (a: Float32Array, b: Float32Array) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[i] * b[i]; return o }
  const mI = mean(I), mp = mean(p), ip = mean(mul(I, p)), ii = mean(mul(I, I)), a = new Float32Array(n), b = new Float32Array(n)
  for (let i = 0; i < n; i++) { a[i] = (ip[i] - mI[i] * mp[i]) / (ii[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i] }
  const ma = mean(a), mb = mean(b), o = new Float32Array(n)
  for (let i = 0; i < n; i++) o[i] = (ma[i] * I[i] + mb[i] - 0.5) * 8
  return o
}
/** Drops the bits that are not joined to what was pointed at. Returns how many pixels stay. */
function keep(g: Float32Array, w: number, h: number, at: Point[], boxed: boolean) {
  const tag = new Int32Array(w * h), size = [0], q = new Int32Array(w * h)
  for (let s = 0; s < w * h; s++) if (g[s] > 0 && !tag[s]) {
    const n = size.length; let a = 0, z = 0; q[z++] = s; tag[s] = n
    while (a < z) { const i = q[a++], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && g[j] > 0 && !tag[j]) { tag[j] = n; q[z++] = j } }
    size.push(z)
  }
  const good = new Set<number>()
  for (const [x, y] of at) for (let r = 0; r < 4; r++) { const i = Math.min(h - 1, Math.max(0, Math.floor(y * h) + (r % 2))) * w + Math.min(w - 1, Math.max(0, Math.floor(x * w) + (r >> 1))); if (tag[i]) good.add(tag[i]) }
  const big = Math.max(...size)
  if (boxed || !good.size) size.forEach((n, i) => { if (i && n > big * 0.08) good.add(i) })
  let sum = 0
  for (let i = 0; i < w * h; i++) if (tag[i]) { if (good.has(tag[i])) sum++; else g[i] = -4 }
  return sum
}
/** Marching squares over the network's own values, so the outline runs between its pixels; then fewer points. */
export function outline(g: Float32Array, w: number, h: number): Point[][] {
  const W = w + 2, v = (x: number, y: number) => (x < 1 || y < 1 || x > w || y > h ? -6 : Math.max(-6, Math.min(6, g[(y - 1) * w + x - 1])))
  const next = new Map<number, number>(), pos = new Map<number, Point>()
  const edge = (x: number, y: number, down: boolean) => { const k = (y * W + x) * 2 + (down ? 1 : 0); if (!pos.has(k)) { const a = v(x, y), b = down ? v(x, y + 1) : v(x + 1, y), t = a / (a - b); pos.set(k, [(x + (down ? 0 : t) - 0.5) / w, (y + (down ? t : 0) - 0.5) / h]) } return k }
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
    const a = v(x, y) > 0 ? 8 : 0, b = v(x + 1, y) > 0 ? 4 : 0, c = v(x + 1, y + 1) > 0 ? 2 : 0, d = v(x, y + 1) > 0 ? 1 : 0, s = a | b | c | d
    if (!s || s === 15) continue
    const T = () => edge(x, y, false), B = () => edge(x, y + 1, false), L = () => edge(x, y, true), R = () => edge(x + 1, y, true), go = (p: number, q: number) => next.set(p, q) // inside on the right
    if (s === 1) go(B(), L()); else if (s === 2) go(R(), B()); else if (s === 3) go(R(), L()); else if (s === 4) go(T(), R()); else if (s === 5) { go(T(), L()); go(B(), R()) } else if (s === 6) go(T(), B()); else if (s === 7) go(T(), L())
    else if (s === 8) go(L(), T()); else if (s === 9) go(B(), T()); else if (s === 10) { go(L(), B()); go(R(), T()) } else if (s === 11) go(R(), T()); else if (s === 12) go(L(), R()); else if (s === 13) go(B(), R()); else if (s === 14) go(L(), B())
  }
  const out: Point[][] = []
  while (next.size) {
    const s = next.keys().next().value!, loop: Point[] = []
    let k: number | undefined = s
    while (k !== undefined && next.has(k)) { loop.push(pos.get(k)!); const n: number = next.get(k)!; next.delete(k); k = n }
    if (loop.length > 9) out.push(simplify(loop, w / h, 0.0009))
  }
  return out.filter((p) => p.length > 3).sort((a, b) => b.length - a.length).slice(0, 12)
}
/** Ramer-Douglas-Peucker on a closed line. `e` is in long edges. */
export function simplify(p: Point[], ratio: number, e: number): Point[] {
  const sx = ratio >= 1 ? 1 : ratio, sy = ratio >= 1 ? 1 / ratio : 1, far = p.reduce((b, q, i) => { const d = Math.hypot((q[0] - p[0][0]) * sx, (q[1] - p[0][1]) * sy); return d > b[1] ? [i, d] : b }, [0, 0])[0], keepIt = new Uint8Array(p.length + 1), line = [...p, p[0]]
  keepIt[0] = keepIt[far] = 1
  const todo: [number, number][] = [[0, far], [far, p.length]]
  while (todo.length) {
    const [a, b] = todo.pop()!, ax = line[a][0] * sx, ay = line[a][1] * sy, ux = line[b][0] * sx - ax, uy = line[b][1] * sy - ay, L = Math.hypot(ux, uy) || 1e-9
    let m = 0, at = -1
    for (let i = a + 1; i < b; i++) { const d = Math.abs((line[i][0] * sx - ax) * uy - (line[i][1] * sy - ay) * ux) / L; if (d > m) { m = d; at = i } }
    if (m > e) { keepIt[at] = 1; todo.push([a, at], [at, b]) }
  }
  return p.filter((_, i) => keepIt[i]).map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4])
}
