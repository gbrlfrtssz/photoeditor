/* Image engine and style solver, running in the browser.
   Tone and colour maths adapted from MirrorLab (MIT, (c) 2025 Pranav Dwivedi, github.com/pronzzz/mirrorlab).
   Order: noise reduction, dehaze, clarity, texture, sharpening; then tone and colour through a 3D LUT; then glow (scatter.ts), vignette and grain.
   Radii are fractions of the long edge, so a small preview matches the full export. */
import { harmonise } from './harmony'
import { brighten, lightOn, warp, type Geo, type Mode } from './geo'
import { glow } from './scatter'
import { BANDS, ZONES, neutral, spline } from './config'
import { ORDER, TABLES } from './films'
import { SCENE_WHITE, develop, sceneLook, seen, withMask } from './scene'
import type { BandName, Config, Mask, Measured, Point, Stroke, Zone } from './types'

/** `scene` marks 16-bit RAW data, see scene.ts. Everything else is an ordinary 8-bit picture. */
export interface Pic { data: Uint8ClampedArray | Uint16Array; width: number; height: number; scene?: boolean }
type RGB = [number, number, number]
const LUT_N = 40
const CENTERS = [0, 30, 60, 120, 180, 220, 270, 320, 360]
export const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const clip = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
export const smooth = (a: number, b: number, x: number) => { const t = clip((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const isLine = (p: Point[]) => p.length === 2 && p[0][0] === 0 && p[0][1] === 0 && p[1][0] === 1 && p[1][1] === 1

function hsv(r: number, g: number, b: number): RGB {
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b)
  if (d <= 1e-6) return [0, 0, mx]
  const h = mx === r ? (((g - b) / d) % 6 + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, d / mx, mx]
}
function unhsv(h: number, s: number, v: number): RGB {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v * (1 - s * clip(Math.min(k, 4 - k))) }
  return [f(5), f(3), f(1)]
}

/** Builds the per-pixel tone and colour function for a configuration. Writes the result into `out`. */
export function toneColour(c: Config) {
  const t = c.temperature / 100, m = c.tint / 100
  const raw = [(1 + 0.35 * t) * (1 + 0.1 * m), 1 - 0.3 * m, (1 - 0.35 * t) * (1 + 0.1 * m)]
  const n = luma(raw[0], raw[1], raw[2]), gain = raw.map((v) => ((v / n) * 2 ** c.exposure) ** (1 / 2.2))
  const hi = (c.highlights / 100) * 0.32, sh = (c.shadows / 100) * 0.32, wh = (c.whites / 100) * 0.25, bl = (c.blacks / 100) * 0.18
  const tone = hi || sh || wh || bl, k = Math.exp((c.contrast / 100) * 0.85)
  const curves = [c.curves.red, c.curves.green, c.curves.blue].map((p) => (isLine(p) ? null : spline(p)))
  const master = isLine(c.curves.rgb) ? null : spline(c.curves.rgb)
  const bands = BANDS.map(([b]) => [c.hsl[b].hue * 0.3, c.hsl[b].saturation / 100, c.hsl[b].luminance / 100])
  const mix = bands.some((b) => b.some(Boolean))
  const zones = ZONES.map((z) => {
    const w = c.grading[z], q = unhsv(w.hue % 360, 1, 1), l = luma(...q)
    return q.map((v) => (v - l) * (w.saturation / 100) * 0.3 + (w.luminance / 100) * 0.25)
  })
  const graded = zones.some((z) => z.some(Boolean)), pivot = 0.5 + (c.grading.balance / 100) * 0.25
  const sat = 1 + c.saturation / 100, vib = c.vibrance / 100
  const sc = (x: number) => (x < 0.5 ? 0.5 * (2 * x) ** k : 1 - 0.5 * (2 - 2 * x) ** k)
  const harmony = c.harmony?.amount ? harmonise(c.harmony) : null
  return (r: number, g: number, b: number, out: { [i: number]: number }, o: number) => {
    r *= gain[0]; g *= gain[1]; b *= gain[2]
    if (tone) {
      const l = luma(r, g, b), dl = hi * smooth(0.45, 1, l) + sh * (1 - smooth(0, 0.55, l)) + wh * smooth(0.7, 1.1, l) + bl * (1 - smooth(0, 0.3, l))
      const l2 = Math.max(l + dl, 0), q = smooth(0.02, 0.2, l), ratio = (l2 / Math.max(l, 1e-4)) * q, add = (l2 - l) * (1 - q), s = 1 - q + ratio
      r = r * s + add; g = g * s + add; b = b * s + add
    }
    r = clip(r); g = clip(g); b = clip(b)
    if (c.contrast) { r = sc(r); g = sc(g); b = sc(b) }
    if (master) { r = master(r); g = master(g); b = master(b) }
    if (curves[0]) r = curves[0](r)
    if (curves[1]) g = curves[1](g)
    if (curves[2]) b = curves[2](b)
    if (sat !== 1) { const l = luma(r, g, b); r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat }
    if (vib) { const l = luma(r, g, b), f = 1 + vib * (1 - clip(Math.max(r, g, b) - Math.min(r, g, b))); r = l + (r - l) * f; g = l + (g - l) * f; b = l + (b - l) * f }
    r = clip(r); g = clip(g); b = clip(b)
    if (mix) {
      const [h, s, v] = hsv(r, g, b), cw = smooth(0, 0.15, Math.max(r, g, b) - Math.min(r, g, b))
      let i = 0
      while (i < 7 && h >= CENTERS[i + 1]) i++
      const w = smooth(0, 1, (h - CENTERS[i]) / (CENTERS[i + 1] - CENTERS[i])), A = bands[i], B = bands[(i + 1) % 8]
      const adj = (j: number) => (A[j] * (1 - w) + B[j] * w) * cw
      ;[r, g, b] = unhsv((h + adj(0) + 360) % 360, s, v)
      const l = luma(r, g, b), ds = 1 + adj(1), dv = 1 + adj(2) * 0.45
      r = clip((l + (r - l) * ds) * dv); g = clip((l + (g - l) * ds) * dv); b = clip((l + (b - l) * ds) * dv)
    }
    if (graded) {
      const l = luma(r, g, b), ws = 1 - smooth(0, pivot, l), wt = smooth(pivot, 1, l), wm = Math.max(1 - ws - wt, 0)
      r += ws * zones[0][0] + wm * zones[1][0] + wt * zones[2][0]
      g += ws * zones[0][1] + wm * zones[1][1] + wt * zones[2][1]
      b += ws * zones[0][2] + wm * zones[1][2] + wt * zones[2][2]
    }
    out[o] = clip(r); out[o + 1] = clip(g); out[o + 2] = clip(b)
    harmony?.(out, o)
  }
}

export function resize(p: Pic, long: number): Pic {
  const s = long / Math.max(p.width, p.height)
  if (s >= 1) return p
  const w = Math.max(1, Math.round(p.width * s)), h = Math.max(1, Math.round(p.height * s)), out = p.scene ? new Uint16Array(w * h * 4) : new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * p.height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * p.height) / h))
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * p.width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * p.width) / w))
      let r = 0, g = 0, b = 0, a = 0
      for (let j = y0; j < y1; j++) for (let i = x0, q = (j * p.width + x0) * 4; i < x1; i++, q += 4) { r += p.data[q]; g += p.data[q + 1]; b += p.data[q + 2]; a += p.data[q + 3] }
      const c = (y1 - y0) * (x1 - x0), o = (y * w + x) * 4
      out[o] = r / c; out[o + 1] = g / c; out[o + 2] = b / c; out[o + 3] = a / c
    }
  }
  return { data: out, width: w, height: h, scene: p.scene }
}

export function gauss(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const f = Math.max(1, Math.floor(sigma / 3))
  if (f > 1) { // wide blurs run on a reduced copy
    const sw = Math.max(1, Math.floor(w / f)), sh = Math.max(1, Math.floor(h / f)), small = new Float32Array(sw * sh), out = new Float32Array(w * h)
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const x0 = Math.floor((x * w) / sw), x1 = Math.floor(((x + 1) * w) / sw), y0 = Math.floor((y * h) / sh), y1 = Math.floor(((y + 1) * h) / sh)
      let s = 0
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) s += src[j * w + i]
      small[y * sw + x] = s / ((x1 - x0) * (y1 - y0))
    }
    const bl = gauss(small, sw, sh, sigma / f)
    for (let y = 0; y < h; y++) {
      const fy = clip(((y + 0.5) * sh) / h - 0.5, 0, sh - 1), y0 = Math.floor(fy), y1 = Math.min(y0 + 1, sh - 1), ty = fy - y0
      for (let x = 0; x < w; x++) {
        const fx = clip(((x + 0.5) * sw) / w - 0.5, 0, sw - 1), x0 = Math.floor(fx), x1 = Math.min(x0 + 1, sw - 1), tx = fx - x0
        out[y * w + x] = (bl[y0 * sw + x0] * (1 - tx) + bl[y0 * sw + x1] * tx) * (1 - ty) + (bl[y1 * sw + x0] * (1 - tx) + bl[y1 * sw + x1] * tx) * ty
      }
    }
    return out
  }
  const r = Math.max(1, Math.ceil(sigma * 3)), k = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)))
  const sum = k.reduce((a, b) => a + b); k.forEach((_, i) => (k[i] /= sum))
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0, o = y * w; x < w; x++) {
    let s = 0
    if (x >= r && x < w - r) for (let i = -r; i <= r; i++) s += src[o + x + i] * k[i + r]
    else for (let i = -r; i <= r; i++) s += src[o + clip(x + i, 0, w - 1)] * k[i + r]
    tmp[o + x] = s
  }
  for (let y = 0; y < h; y++) for (let i = -r; i <= r; i++) {
    const q = clip(y + i, 0, h - 1) * w, o = y * w, kk = k[i + r]
    for (let x = 0; x < w; x++) out[o + x] += tmp[q + x] * kk
  }
  return out
}

function detail(p: Pic, c: Config): Pic {
  if (!(c.noise_reduction || c.clarity || c.texture || c.dehaze || c.sharpness)) return p
  const { width: w, height: h } = p, n = w * h, long = Math.max(w, h), S = p.scene ? SCENE_WHITE : 255, d = p.scene ? new Uint16Array(p.data) : new Uint8ClampedArray(p.data)
  const put = p.scene ? (i: number, v: number) => { d[i] = v < 0 ? 0 : v > 65535 ? 65535 : v } : (i: number, v: number) => { d[i] = v }
  let l = new Float32Array(n)
  for (let i = 0, q = 0; i < n; i++, q += 4) l[i] = luma(d[q], d[q + 1], d[q + 2]) / S
  if (c.noise_reduction) {
    const k = c.noise_reduction / 100, s = Math.max(0.6, (long / 1200) * (0.5 + 2 * k))
    // Colour noise: blur the colour, keep the brightness. Brightness noise: smooth only where neighbours are alike.
    const cr = new Float32Array(n), cb = new Float32Array(n)
    for (let i = 0, q = 0; i < n; i++, q += 4) { cr[i] = d[q] / S - l[i]; cb[i] = d[q + 2] / S - l[i] }
    const br = gauss(cr, w, h, s), bb = gauss(cb, w, h, s), y2 = new Float32Array(l), R = Math.max(1, Math.min(4, Math.round(long / 1400))), v = (10 + 45 * k) / 255, amt = 0.4 + 0.6 * k
    for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) {
      const i = y * w + x, c0 = l[i]
      let s1 = 0, s2 = 0
      for (let j = -R; j <= R; j++) for (let m = -R; m <= R; m++) { const u = l[i + j * w + m], e = (u - c0) / v, q = 1 / (1 + e * e * e * e); s1 += u * q; s2 += q }
      y2[i] = c0 + (s1 / s2 - c0) * amt
    }
    l = y2
    for (let i = 0, q = 0; i < n; i++, q += 4) { const r = l[i] + br[i], b = l[i] + bb[i]; put(q, r * S); put(q + 2, b * S); put(q + 1, ((l[i] - 0.2126 * r - 0.0722 * b) / 0.7152) * S) }
  }
  if (!(c.clarity || c.texture || c.dehaze || c.sharpness)) return { data: d, width: w, height: h, scene: p.scene }
  const wide = c.clarity || c.dehaze ? gauss(l, w, h, Math.max(1, long * 0.02)) : null
  const t1 = c.texture ? gauss(l, w, h, Math.max(0.5, long * 0.0005)) : null, t2 = c.texture ? gauss(l, w, h, Math.max(1, long * 0.003)) : null
  const sp = c.sharpness ? gauss(l, w, h, Math.max(0.5, long * 0.0004)) : null
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    let add = 0, r = d[q] / S, g = d[q + 1] / S, b = d[q + 2] / S
    if (c.clarity) add += (l[i] - wide![i]) * (c.clarity / 100) * 0.8 * Math.max(0, 1 - (2 * l[i] - 1) ** 2)
    if (t1) add += (t1[i] - t2![i]) * (c.texture / 100) * 1.2
    if (sp) add += (l[i] - sp[i]) * (c.sharpness / 100) * 2
    if (c.dehaze) {
      const a = (c.dehaze / 100) * 0.4 * wide![i], e = Math.max(1 - a, 0.05), s = 1 + (c.dehaze / 100) * 0.2
      r = (r - a) / e; g = (g - a) / e; b = (b - a) / e
      const m = luma(r, g, b)
      r = m + (r - m) * s; g = m + (g - m) * s; b = m + (b - m) * s
    }
    put(q, (r + add) * S); put(q + 1, (g + add) * S); put(q + 2, (b + add) * S)
  }
  return { data: d, width: w, height: h, scene: p.scene }
}

const FN = 17
let filmBytes: Uint8Array | null = null
/** Film simulation: a table for colour, a filtered grey mix for Acros and Monochrome. Starts from a Provia-like picture. */
export function filmColour(id: string) {
  const [base, filter] = id.split('-'), at = ORDER.indexOf(id)
  if (at < 0) {
    if (base !== 'acros' && base !== 'mono') return null
    const w = { y: [0.32, 0.63, 0.05], r: [0.6, 0.36, 0.04], g: [0.12, 0.8, 0.08] }[filter] ?? [0.2126, 0.7152, 0.0722]
    return (c: number[]) => { const v = (w[0] * c[0] ** 2.2 + w[1] * c[1] ** 2.2 + w[2] * c[2] ** 2.2) ** (1 / 2.2); c[0] = c[1] = c[2] = v }
  }
  filmBytes ??= Uint8Array.from(atob(TABLES), (x) => x.charCodeAt(0))
  const t = filmBytes, o = at * FN ** 3 * 3, n = FN - 1
  return (c: number[]) => {
    const f = c.map((v) => v * n), i = f.map((v) => Math.min(Math.floor(v), n - 1)), d = f.map((v, k) => v - i[k]), r = [0, 0, 0]
    for (let k = 0; k < 8; k++) {
      const x = k & 1, y = (k >> 1) & 1, z = k >> 2, w = (x ? d[0] : 1 - d[0]) * (y ? d[1] : 1 - d[1]) * (z ? d[2] : 1 - d[2]), q = o + (((i[2] + z) * FN + i[1] + y) * FN + i[0] + x) * 3
      for (let j = 0; j < 3; j++) r[j] += t[q + j] * w
    }
    for (let j = 0; j < 3; j++) c[j] = r[j] / 255
  }
}

/** The whole per-pixel edit. With a film simulation, exposure and white balance come before the film and the rest after, as in the camera. */
function look3(c: Config) {
  const film = c.film === 'none' || !c.film_amount ? null : filmColour(c.film)
  if (!film) return toneColour(c)
  const pre = toneColour({ ...neutral(), exposure: c.exposure, temperature: c.temperature, tint: c.tint }), post = toneColour({ ...c, exposure: 0, temperature: 0, tint: 0 }), k = c.film_amount / 100, b = [0, 0, 0]
  return (r: number, g: number, bl: number, out: { [i: number]: number }, o: number) => {
    pre(r, g, bl, b, 0)
    const x = b[0], y = b[1], z = b[2]
    film(b)
    post(x + (b[0] - x) * k, y + (b[1] - y) * k, z + (b[2] - z) * k, out, o)
  }
}

const luts = new Map<string, Float32Array>()
const toneOnly = (c: Config) => JSON.stringify({ ...c, clarity: 0, texture: 0, dehaze: 0, sharpness: 0, noise_reduction: 0, vignette: 0, grain: 0, grain_size: 25, masks: [], glow: 0 })
const NO_TONE = toneOnly(neutral())
function lut(c: Config) {
  const key = toneOnly(c)
  let t = luts.get(key)
  if (!t) {
    t = new Float32Array(LUT_N ** 3 * 3)
    const f = look3(c), m = LUT_N - 1
    for (let b = 0, o = 0; b < LUT_N; b++) for (let g = 0; g < LUT_N; g++) for (let r = 0; r < LUT_N; r++, o += 3) f(r / m, g / m, b / m, t, o)
    if (luts.size > 11) luts.delete(luts.keys().next().value!)
    luts.set(key, t)
  }
  return t
}

/** The colour table of an edit, for pictures that are drawn on the graphics card. Null when the edit leaves tone and colour alone. */
export const table = (c: Config) => (toneOnly(c) === NO_TONE ? null : lut(c))

function noiseGrid(gw: number, gh: number) { // repeatable normal noise
  let a = 0x9e3779b9
  const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const g = new Float32Array(gw * gh)
  for (let i = 0; i < g.length; i++) g[i] = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.283185 * rnd())
  return g
}

function tone(p: Pic, c: Config): Pic {
  if (toneOnly(c) === NO_TONE) return p
  const t = lut(c), d = new Uint8ClampedArray(p.data), n = LUT_N, s = (n - 1) / 255, G = n * 3, B = n * n * 3
  for (let q = 0; q < d.length; q += 4) {
    const fr = d[q] * s, fg = d[q + 1] * s, fb = d[q + 2] * s, ir = Math.min(fr | 0, n - 2), ig = Math.min(fg | 0, n - 2), ib = Math.min(fb | 0, n - 2), a = fr - ir, e = fg - ig, f = fb - ib
    const o = (ib * n * n + ig * n + ir) * 3
    const w0 = (1 - a) * (1 - e) * (1 - f), w1 = a * (1 - e) * (1 - f), w2 = (1 - a) * e * (1 - f), w3 = a * e * (1 - f), w4 = (1 - a) * (1 - e) * f, w5 = a * (1 - e) * f, w6 = (1 - a) * e * f, w7 = a * e * f
    for (let j = 0; j < 3; j++) { const k = o + j; d[q + j] = (t[k] * w0 + t[k + 3] * w1 + t[k + G] * w2 + t[k + G + 3] * w3 + t[k + B] * w4 + t[k + B + 3] * w5 + t[k + B + G] * w6 + t[k + B + G + 3] * w7) * 255 }
  }
  return { data: d, width: p.width, height: p.height }
}

function finish(p: Pic, c: Config): Pic {
  const { width: w, height: h } = p, d = new Uint8ClampedArray(p.data)
  let g: Float32Array | null = null, gw = 0, gh = 0, soft = 1
  if (c.grain) {
    // Cells finer than the picture's own pixels average out, as they do when a large photo is seen small.
    const long = Math.max(w, h), fine = 3000 / (1 + (c.grain_size / 100) * 4), cells = Math.min(fine, long)
    soft = Math.max(0.35, cells / fine)
    gw = Math.max(2, Math.round((w / long) * cells)); gh = Math.max(2, Math.round((h / long) * cells)); g = noiseGrid(gw, gh)
  }
  const v = c.vignette / 100, amp = (c.grain / 100) * 0.11 * soft
  if (!g && !v) return { data: d, width: w, height: h }
  for (let y = 0, q = 0; y < h; y++) {
    const dy = ((y + 0.5) / h - 0.5) * 2, fy = clip(((y + 0.5) * gh) / h - 0.5, 0, gh - 1), y0 = Math.floor(fy), ty = fy - y0, r0 = y0 * gw, r1 = Math.min(y0 + 1, gh - 1) * gw
    for (let x = 0; x < w; x++, q += 4) {
      let r = d[q], gg = d[q + 1], b = d[q + 2]
      if (v) {
        const dx = ((x + 0.5) / w - 0.5) * 2, k = smooth(0.35, 1.05, Math.sqrt((dx * dx + dy * dy) / 2)) * Math.abs(v)
        if (v < 0) { r *= 1 - k; gg *= 1 - k; b *= 1 - k } else { r += (255 - r) * k; gg += (255 - gg) * k; b += (255 - b) * k }
      }
      if (g) {
        const fx = clip(((x + 0.5) * gw) / w - 0.5, 0, gw - 1), x0 = fx | 0, x1 = Math.min(x0 + 1, gw - 1), tx = fx - x0
        const z = (g[r0 + x0] * (1 - tx) + g[r0 + x1] * tx) * (1 - ty) + (g[r1 + x0] * (1 - tx) + g[r1 + x1] * tx) * ty
        const e = z * amp * 255 * (1 - 0.6 * Math.abs((2 * luma(r, gg, b)) / 255 - 1))
        r += e; gg += e; b += e
      }
      d[q] = r; d[q + 1] = gg; d[q + 2] = b
    }
  }
  return { data: d, width: w, height: h }
}

// ---------- masks ----------

const GRID = 1000
const areas = new Map<string, Float32Array>()
/** Squared distance to the nearest zero of f, along one line (Felzenszwalb and Huttenlocher). */
function near1(f: Float32Array, n: number, v: Int32Array, z: Float32Array, out: Float32Array) {
  let k = 0
  v[0] = 0; z[0] = -1e20; z[1] = 1e20
  for (let q = 1; q < n; q++) { let s: number; do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p) } while (s <= z[k] && --k > -1); v[++k] = q; z[k] = s; z[k + 1] = 1e20 }
  for (let q = 0, i = 0; q < n; q++) { while (z[i + 1] < q) i++; out[q] = (q - v[i]) ** 2 + f[v[i]] }
}
function edgeDistance(on: Uint8Array, want: number, w: number, h: number) {
  const g = new Float32Array(w * h), n = Math.max(w, h), f = new Float32Array(n), o = new Float32Array(n), v = new Int32Array(n + 1), z = new Float32Array(n + 2)
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = on[y * w + x] === want ? 0 : 1e9; near1(f, h, v, z, o); for (let y = 0; y < h; y++) g[y * w + x] = o[y] }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; near1(f, w, v, z, o); for (let x = 0; x < w; x++) g[y * w + x] = Math.sqrt(o[x]) }
  return g
}
/** A filled outline with its edge moved by `grow` and softened by `feather`, both 0..100 of 6% of the long side. */
function areaCover(area: Point[][], grow: number, feather: number, w: number, h: number) {
  const id = JSON.stringify([area, grow, feather, w, h]), old = areas.get(id)
  if (old) return old
  const x = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!
  x.beginPath(); for (const p of area) { p.forEach(([a, b], i) => (i ? x.lineTo(a * w, b * h) : x.moveTo(a * w, b * h))); x.closePath() }
  x.fill('evenodd')
  const px = x.getImageData(0, 0, w, h).data, out = new Float32Array(w * h), push = (grow / 100) * 0.06 * GRID, soft = (feather / 100) * 0.06 * GRID
  if (!push && soft < 0.5) for (let i = 0; i < out.length; i++) out[i] = px[i * 4 + 3] / 255
  else {
    const on = new Uint8Array(w * h); for (let i = 0; i < on.length; i++) on[i] = px[i * 4 + 3] > 127 ? 1 : 0
    const out1 = edgeDistance(on, 1, w, h), in1 = edgeDistance(on, 0, w, h), s = Math.max(0.7, soft)
    for (let i = 0; i < out.length; i++) out[i] = smooth(-s, s, (on[i] ? in1[i] - 0.5 : 0.5 - out1[i]) + push)
  }
  if (areas.size > 24) areas.delete(areas.keys().next().value!)
  areas.set(id, out)
  return out
}
const painted = new Map<string, { g: Float32Array; w: number; h: number }>()
/** Brush strokes drawn on a fixed grid, so the preview and the export get the same shape. `base` is what they start from. */
function paint(strokes: Stroke[], ratio: number, start: (x: number, y: number) => number, key: string, grow = 0, feather = 0) {
  const id = JSON.stringify(strokes.map((s) => ({ ...s, levels: 0 }))) + key + ratio + '/' + grow + '/' + feather
  const old = painted.get(id)
  if (old) return old
  const w = ratio >= 1 ? GRID : Math.max(1, Math.round(GRID * ratio)), h = ratio >= 1 ? Math.max(1, Math.round(GRID / ratio)) : GRID, g = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = start((x + 0.5) / w, (y + 0.5) / h)
  for (const s of strokes) {
    if (s.area) { const c = areaCover(s.area, s.erase ? -grow : grow, feather, w, h); for (let i = 0; i < g.length; i++) if (c[i]) g[i] = s.erase ? g[i] * (1 - c[i]) : Math.max(g[i], c[i]); continue }
    const R = Math.max(1, s.size * GRID), inner = R * (1 - s.feather / 100) * 0.98, cov = new Float32Array(w * h), P = s.points.map(([x, y]) => [x * w, y * h])
    for (let i = 0; i < P.length; i++) {
      const [ax, ay] = P[i], [bx, by] = P[Math.min(i + 1, P.length - 1)], ux = bx - ax, uy = by - ay, L = ux * ux + uy * uy
      if (i === P.length - 1 && P.length > 1) break
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + R)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + R))
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const t = L ? clip(((x + 0.5 - ax) * ux + (y + 0.5 - ay) * uy) / L) : 0, d = Math.hypot(x + 0.5 - ax - t * ux, y + 0.5 - ay - t * uy)
        if (d < R) { const v = 1 - smooth(inner, R, d), o = y * w + x; if (v > cov[o]) cov[o] = v }
      }
    }
    for (let i = 0; i < g.length; i++) if (cov[i]) g[i] = s.erase ? g[i] * (1 - cov[i]) : Math.max(g[i], cov[i])
  }
  const out = { g, w, h }
  if (painted.size > 7) painted.delete(painted.keys().next().value!)
  painted.set(id, out)
  return out
}

/** How strongly a mask covers each pixel, 0..1. Ranges read the original photo, so edits never move the selection. */
export function maskAlpha(src: Pic, m: Mask): Float32Array {
  const { width: w, height: h, data: d } = src, out = new Float32Array(w * h), ratio = w / h, [ax, ay] = m.a, [bx, by] = m.b
  const ux = (bx - ax) * ratio, uy = by - ay, L = ux * ux + uy * uy, inner = 1 - m.feather / 100, turn = ((m.angle ?? 0) * Math.PI) / 180, tc = Math.cos(turn), ts = Math.sin(turn), drawn = m.type === 'brush' || m.type === 'object' || m.type === 'shape'
  const shape = (x: number, y: number) => {
    if (drawn) return 0
    if (m.type === 'linear') return L < 1e-6 ? 0 : 1 - smooth(0, 1, ((x - ax) * ratio * ux + (y - ay) * uy) / L)
    if (m.type === 'radial') return 1 - smooth(inner * 0.98, 1, Math.hypot(((x - ax) * ratio * tc + (y - ay) * ts) / Math.max(bx * ratio, 1e-3), ((y - ay) * tc - (x - ax) * ratio * ts) / Math.max(by, 1e-3)))
    return 1
  }
  const pt = m.strokes.length || drawn ? paint(m.strokes, ratio, shape, JSON.stringify([m.type, m.a, m.b, m.feather, m.angle]), m.grow ?? 0, drawn ? (m.type === 'brush' ? 4 : m.feather) : 4) : null
  const lo = m.range[0] / 100, hi = m.range[1] / 100, ranged = lo > 0 || hi < 1, soft = 0.02 + (m.feather / 100) * 0.16
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    let v: number
    if (pt) {
      const fx = clip(((x + 0.5) * pt.w) / w - 0.5, 0, pt.w - 1), fy = clip(((y + 0.5) * pt.h) / h - 0.5, 0, pt.h - 1), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(x0 + 1, pt.w - 1), y1 = Math.min(y0 + 1, pt.h - 1), tx = fx - x0, ty = fy - y0
      v = (pt.g[y0 * pt.w + x0] * (1 - tx) + pt.g[y0 * pt.w + x1] * tx) * (1 - ty) + (pt.g[y1 * pt.w + x0] * (1 - tx) + pt.g[y1 * pt.w + x1] * tx) * ty
    } else v = shape((x + 0.5) / w, (y + 0.5) / h)
    if (v > 0 && (ranged || m.type === 'colour')) {
      const q = i * 4, r = d[q] / 255, g = d[q + 1] / 255, b = d[q + 2] / 255
      if (ranged) { const l = luma(r, g, b); if (lo > 0) v *= smooth(lo - soft, lo, l); if (hi < 1) v *= 1 - smooth(hi, hi + soft, l) }
      if (m.type === 'colour') {
        if (!m.picked) v = 0
        else { const [hh] = hsv(r, g, b), dist = Math.abs(((hh - m.hue + 540) % 360) - 180), half = m.width / 2; v *= (1 - smooth(half, half + 4 + (m.feather / 100) * 30, dist)) * smooth(0.03, 0.12, Math.max(r, g, b) - Math.min(r, g, b)) }
      }
    }
    out[i] = m.invert ? 1 - v : v
  }
  return out
}

/** Glow is added after the layers, see scatter.ts. */
const toned = (m: Mask) => Object.entries(m.adjust).some(([k, v]) => v && k !== 'glow')
/** The layers that change something, bottom first. One that covers those below it counts even without an edit of its own. */
const layers = (c: Config) => { const on = c.masks.filter((m) => m.on && (m.amount ?? 100) > 0); return on.filter((m, i) => toned(m) || (m.cover && i > 0)) }

function local(base: Pic, below: Pic, src: Pic, m: Mask): Pic {
  const c = { ...neutral(), ...m.adjust, glow: neutral().glow }, from = m.cover ? base : below
  const a = maskAlpha(src, m), f = (m.amount ?? 100) / 100, e = toned(m) ? tone(detail(from, c), c).data : from.data, d = new Uint8ClampedArray(below.data)
  for (let i = 0, q = 0; i < a.length; i++, q += 4) if (a[i] > 0.002) for (let j = 0; j < 3; j++) d[q + j] += ((m.cover ? base.data[q + j] + (e[q + j] - base.data[q + j]) * f : d[q + j] + (e[q + j] - d[q + j]) * f) - d[q + j]) * a[i]
  return { data: d, width: base.width, height: base.height }
}

function renderScene(src: Pic, c: Config): Pic {
  const p = develop(detail(src, c), c), on = layers(c), base = on.length > 1 ? new Uint8ClampedArray(p.data) : p.data, d = p.data
  let view: Pic | null = null
  for (const m of on) {
    if (m.type === 'colour' || m.range[0] > 0 || m.range[1] < 100) view ??= seen(src)
    const a = maskAlpha(view ?? src, m), f = (m.amount ?? 100) / 100, n = withMask(c, m.adjust), e = develop(detail(src, n), n).data
    for (let i = 0, q = 0; i < a.length; i++, q += 4) if (a[i] > 0.002) for (let j = 0; j < 3; j++) { const own = (e[q + j] - base[q + j]) * f; d[q + j] += (m.cover ? base[q + j] + own - d[q + j] : own) * a[i] }
  }
  return p
}

/** The edit before glow, vignette and grain. The last one of a small picture is kept, so the glow sliders do not wait for the rest. */
const done = new WeakMap<Pic, { key: string; pic: Pic }>()
function coloured(src: Pic, c: Config): Pic {
  if (!c.glow.on || Math.max(src.width, src.height) > 1600) return colour(src, c)
  const key = JSON.stringify({ ...c, glow: 0, vignette: 0, grain: 0, grain_size: 0, masks: c.masks.map((m) => ({ ...m, adjust: { ...m.adjust, glow: 0 }, name: 0 })) }), old = done.get(src)
  if (old?.key === key) return old.pic
  const pic = colour(src, c)
  done.set(src, { key, pic })
  return pic
}
function colour(src: Pic, c: Config): Pic {
  if (src.scene) return renderScene(src, c)
  const base = tone(detail(src, c), c)
  let p = base
  for (const m of layers(c)) p = local(base, p, src, m)
  return p
}
/** Returns a new picture; the input is never modified. */
// The colours of the last few pictures, before the frame is drawn, so turning a photo does not edit it again at every step.
const drawn = new WeakMap<Pic, { key: string; pic: Pic }>(), lit = new WeakMap<Pic, { key: string; pic: Pic }>()
/** The whole edit. With a `geo`, also the lens, the turn and the crop; vignette and grain belong to the finished frame, so they come last. */
export function render(src: Pic, c: Config, geo?: Geo | null, mode: Mode = 'crop', fine = false): Pic {
  let from = src
  if (geo && lightOn(geo)) {
    const key = JSON.stringify([geo.lens.vignetting, geo.lens.profile!.light]), was = lit.get(src)
    from = was?.key === key ? was.pic : brighten(src, geo)
    if (!fine) lit.set(src, { key, pic: from })
  }
  const key = JSON.stringify({ ...c, vignette: 0, grain: 0, grain_size: 0 }), was = drawn.get(from), pic = was?.key === key ? was.pic : glow(coloured(from, c), from, c)
  if (!fine) drawn.set(from, { key, pic })
  return finish(geo ? warp(pic, geo, mode, fine) : pic, mode === 'whole' ? { ...c, vignette: 0 } : c)
}
/** The colours of an edit as a table for video editors. */
export function cube(c: Config, name: string, n = 33): string {
  const f = look3({ ...c, masks: [] }), o = [0, 0, 0], lines = [`TITLE "${name.replace(/[^\x20-\x7e]|"/g, '')}"`, '# Afterframe. For footage in Rec.709 or sRGB.', `LUT_3D_SIZE ${n}`, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1']
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) { f(r / (n - 1), g / (n - 1), b / (n - 1), o, 0); lines.push(o.map((v) => clip(v).toFixed(6)).join(' ')) }
  return lines.join('\n') + '\n'
}

/** Average colour around a point, for the colour range. */
export function pick(src: Pic, x: number, y: number) {
  const cx = Math.round(x * (src.width - 1)), cy = Math.round(y * (src.height - 1)), s = [0, 0, 0]
  let n = 0
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const q = (clip(cy + j, 0, src.height - 1) * src.width + clip(cx + i, 0, src.width - 1)) * 4; s[0] += src.data[q]; s[1] += src.data[q + 1]; s[2] += src.data[q + 2]; n++ }
  const [r, g, b] = s.map((v) => v / n / 255), [hue] = hsv(r, g, b)
  return { hue: Math.round(hue), grey: Math.max(r, g, b) - Math.min(r, g, b) < 0.05 }
}

// ---------- measuring a look and solving for the sliders ----------
// Matches colour statistics in Lab, after Reinhard et al. 2001, but the answer is slider values, not repainted pixels.

const PCT = [1, 5, 10, 25, 50, 75, 90, 95, 99]
type Sample = Float64Array
interface Look { tone: number[]; casts: [number, number][]; share: number[]; chroma: number[] }

function sample(p: Pic, n = 4000): Sample {
  const S = p.scene ? SCENE_WHITE : 255, s = resize(p, 256), total = s.width * s.height, m = Math.min(n, total), out = new Float64Array(m * 3)
  for (let i = 0; i < m; i++) { // golden-ratio steps: an even spread that is the same every time
    const q = (total <= n ? i : Math.floor(((i * 0.6180339887) % 1) * total)) * 4
    for (let j = 0; j < 3; j++) out[i * 3 + j] = s.data[q + j] / S
  }
  return out
}
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const fl = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
function toLab(s: Sample): Float64Array {
  const o = new Float64Array(s.length)
  for (let i = 0; i < s.length; i += 3) {
    const r = lin(s[i]), g = lin(s[i + 1]), b = lin(s[i + 2])
    const x = fl((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = fl(0.2126 * r + 0.7152 * g + 0.0722 * b), z = fl((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
    o[i] = 116 * y - 16; o[i + 1] = 500 * (x - y); o[i + 2] = 200 * (y - z)
  }
  return o
}
const pct = (sorted: Float64Array, p: number) => { const f = ((sorted.length - 1) * p) / 100, i = Math.floor(f); return sorted[i] + (sorted[Math.min(i + 1, sorted.length - 1)] - sorted[i]) * (f - i) }

function look(s: Sample): Look {
  const lab = toLab(s), n = s.length / 3, L = new Float64Array(n), C = new Float64Array(n)
  for (let i = 0; i < n; i++) { L[i] = lab[i * 3]; C[i] = Math.hypot(lab[i * 3 + 1], lab[i * 3 + 2]) }
  const casts: [number, number][] = [], share: number[] = []
  for (let z = 0; z < 3; z++) {
    const w = new Float64Array(n), near: number[] = []
    let tot = 0
    for (let i = 0; i < n; i++) {
      const a = 1 - smooth(20, 45, L[i]), b = smooth(55, 80, L[i])
      w[i] = z === 0 ? a : z === 2 ? b : Math.max(1 - a - b, 0)
      tot += w[i]
      if (w[i] > 0.3) near.push(C[i])
    }
    share.push(tot / n)
    if (tot < 1e-3) { casts.push([0, 0]); continue }
    // Near-neutral pixels show the grade; strongly coloured ones mostly show the subject.
    const lim = near.length ? pct(Float64Array.from(near).sort(), 40) : 200
    let ts = 0, sa = 0, sb = 0, ma = 0, mb = 0
    for (let i = 0; i < n; i++) { const q = w[i] / (1 + Math.exp(clip((C[i] - lim) / 2, -30, 30))) + 1e-9, a = lab[i * 3 + 1], b = lab[i * 3 + 2]; ts += q; sa += q * a; sb += q * b; ma += w[i] * a; mb += w[i] * b }
    casts.push([(0.65 * sa) / ts + (0.35 * ma) / tot, (0.65 * sb) / ts + (0.35 * mb) / tot])
  }
  const mean = C.reduce((a, b) => a + b, 0) / n
  L.sort(); C.sort()
  return { tone: PCT.map((p) => pct(L, p)), casts, share, chroma: [mean, pct(C, 50), pct(C, 90)] }
}

/** Black and white, including toned black and white, where colour depends on brightness only. */
function isMono(s: Sample) {
  const lab = toLab(s), n = s.length / 3, o = Array.from({ length: n }, (_, i) => i).sort((a, b) => lab[a * 3] - lab[b * 3])
  let sum = 0
  for (let k = 0; k < 20; k++) {
    const g = o.slice(Math.floor((k * n) / 20), Math.floor(((k + 1) * n) / 20))
    if (!g.length) continue
    const a = g.reduce((t, i) => t + lab[i * 3 + 1], 0) / g.length, b = g.reduce((t, i) => t + lab[i * 3 + 2], 0) / g.length
    sum += g.reduce((t, i) => t + Math.hypot(lab[i * 3 + 1] - a, lab[i * 3 + 2] - b), 0) / g.length
  }
  return sum / 20 < 1.6
}

function bandStats(s: Sample) {
  const lab = toLab(s), n = s.length / 3, acc = BANDS.map(() => ({ n: 0, c: 0, x: 0, y: 0 }))
  for (let i = 0; i < n; i++) {
    const C = Math.hypot(lab[i * 3 + 1], lab[i * 3 + 2])
    if (C <= 6) continue
    const h = hsv(s[i * 3], s[i * 3 + 1], s[i * 3 + 2])[0]
    let best = 0, bd = 999
    for (let k = 0; k < 8; k++) { const d = Math.abs(((h - CENTERS[k] + 540) % 360) - 180); if (d < bd) { bd = d; best = k } }
    const a = acc[best]; a.n++; a.c += C; a.x += Math.cos((h * Math.PI) / 180); a.y += Math.sin((h * Math.PI) / 180)
  }
  return acc.map((a) => ({ share: a.n / n, chroma: a.c / (a.n || 1), hue: ((Math.atan2(a.y, a.x) * 180) / Math.PI + 360) % 360 }))
}

function palette(s: Sample, k = 5) {
  const lab = toLab(s), n = s.length / 3
  const c: number[][] = [[lab[0], lab[1], lab[2]]], dist = (i: number, q: number[]) => (lab[i * 3] - q[0]) ** 2 + (lab[i * 3 + 1] - q[1]) ** 2 + (lab[i * 3 + 2] - q[2]) ** 2
  while (c.length < k) { let far = 0, fd = -1; for (let i = 0; i < n; i += 3) { const d = Math.min(...c.map((q) => dist(i, q))); if (d > fd) { fd = d; far = i } } c.push([lab[far * 3], lab[far * 3 + 1], lab[far * 3 + 2]]) }
  let sums: number[][] = []
  for (let it = 0; it < 10; it++) {
    sums = c.map(() => [0, 0, 0, 0, 0, 0, 0])
    for (let i = 0; i < n; i++) { let b = 0, bd = Infinity; c.forEach((q, j) => { const d = dist(i, q); if (d < bd) { bd = d; b = j } }); const t = sums[b]; t[0]++; for (let j = 0; j < 3; j++) { t[1 + j] += lab[i * 3 + j]; t[4 + j] += s[i * 3 + j] } }
    sums.forEach((t, j) => { if (t[0]) c[j] = [t[1] / t[0], t[2] / t[0], t[3] / t[0]] })
  }
  return sums.filter((t) => t[0]).sort((a, b) => b[0] - a[0]).map((t) => '#' + [4, 5, 6].map((j) => Math.round((t[j] / t[0]) * 255).toString(16).padStart(2, '0')).join(''))
}

export function measure(p: Pic): Measured {
  const s = sample(p), f = look(s), n = s.length / 3, r1 = (v: number) => Math.round(v * 10) / 10
  let lo = 0, hi = 0
  for (let i = 0; i < s.length; i += 3) { if (Math.max(s[i], s[i + 1], s[i + 2]) < 0.012) lo++; if (Math.min(s[i], s[i + 1], s[i + 2]) > 0.988) hi++ }
  return {
    black_level: r1(f.tone[0]), median_brightness: r1(f.tone[4]), white_level: r1(f.tone[8]), contrast_range: r1(f.tone[6] - f.tone[2]), average_chroma: r1(f.chroma[0]),
    casts: Object.fromEntries(ZONES.map((z, i) => [z, { green_red: r1(f.casts[i][0]), blue_yellow: r1(f.casts[i][1]) }])) as Measured['casts'],
    clipped_shadows_pct: r1((lo / n) * 100), clipped_highlights_pct: r1((hi / n) * 100), black_and_white: isMono(s), palette: palette(s),
  }
}

const rms = (a: number[], b: number[]) => Math.sqrt(a.reduce((t, v, i) => t + (v - b[i]) ** 2, 0) / a.length)
function distance(a: Look, b: Look) {
  let s = 0, t = 0
  for (let i = 0; i < 3; i++) { const w = Math.sqrt(a.share[i] * b.share[i]); s += w * ((a.casts[i][0] - b.casts[i][0]) ** 2 + (a.casts[i][1] - b.casts[i][1]) ** 2); t += w }
  return (rms(a.tone, b.tone) + Math.sqrt(s / Math.max(t, 1e-6)) + rms(a.chroma, b.chroma)) / 3
}

// Name, smallest and largest value the solver may use, and how reluctant it is to use it.
const PARAMS = [['exposure', -1.6, 1.6, 1.2], ['contrast', -60, 60, 1], ['highlights', -80, 60, 0.9], ['shadows', -60, 80, 0.9], ['whites', -60, 60, 1], ['blacks', -70, 60, 1],
  ['temperature', -70, 70, 1.1], ['tint', -45, 45, 1.3], ['saturation', -85, 60, 0.9], ['vibrance', -50, 50, 1.2]] as const
export interface Transfer { tone: number; shadows_tint: number; midtones_tint: number; highlights_tint: number; saturation: number; colour_bands: number }
export const DEFAULT_TRANSFER: Transfer = { tone: 0.65, shadows_tint: 0.7, midtones_tint: 0.55, highlights_tint: 0.65, saturation: 0.75, colour_bands: 0.4 }
export interface Report { distance_before: number; distance_after: number; closer_pct: number; explanations: { control: string; value: string; why: string }[]; differences: string[] }

function toConfig(x: number[], mono: boolean, base: Partial<Config>): Config {
  const c = { ...neutral(), ...base }
  PARAMS.forEach(([n, lo, hi], i) => (c[n] = (lo + hi) / 2 + (x[i] * (hi - lo)) / 2))
  if (mono) { c.saturation = -100; c.vibrance = 0 }
  ZONES.forEach((z, i) => { const u = x[10 + i * 2] * 45, v = x[11 + i * 2] * 45; c.grading[z] = { hue: ((Math.atan2(v, u) * 180) / Math.PI + 360) % 360, saturation: Math.min(100, Math.hypot(u, v)), luminance: 0 } })
  c.curves.rgb = [[0, Math.max(0, x[16]) * 0.16], [1, 1 - Math.max(0, x[17]) * 0.16]]
  return c
}
function apply(c: Config, s: Sample, scene?: boolean): Sample { const f = scene ? sceneLook(c) : toneColour(c), o = new Float64Array(s.length); for (let i = 0; i < s.length; i += 3) f(s[i], s[i + 1], s[i + 2], o, i); return o }

function solveLinear(A: number[][], b: number[]) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]])
  for (let i = 0; i < n; i++) {
    let p = i
    for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j
    ;[M[i], M[p]] = [M[p], M[i]]
    for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k] }
  }
  const x = Array(n).fill(0)
  for (let i = n - 1; i >= 0; i--) x[i] = (M[i][n] - M[i].slice(i + 1, n).reduce((t, v, k) => t + v * x[i + 1 + k], 0)) / M[i][i]
  return x as number[]
}

/** Levenberg-Marquardt with box limits. */
function minimise(f: (x: number[]) => number[], x: number[], lo: number[], hi: number[]) {
  let r = f(x), cost = r.reduce((t, v) => t + v * v, 0), mu = 1
  for (let it = 0; it < 40; it++) {
    const J = x.map((v, i) => { const h = v < 0.9 ? 0.02 : -0.02, y = [...x]; y[i] += h; return f(y).map((q, k) => (q - r[k]) / h) })
    const g = J.map((c) => c.reduce((t, v, k) => t + v * r[k], 0))
    const free = x.map((v, i) => i).filter((i) => !((x[i] <= lo[i] + 1e-9 && g[i] > 0) || (x[i] >= hi[i] - 1e-9 && g[i] < 0)))
    if (!free.length) break
    const H = free.map((i) => free.map((j) => J[i].reduce((t, v, k) => t + v * J[j][k], 0)))
    let better = false
    for (let k = 0; k < 8 && !better; k++) {
      const d = solveLinear(H.map((row, i) => row.map((v, j) => (i === j ? v * (1 + mu) + 1e-6 : v))), free.map((i) => -g[i]))
      const y = [...x]
      free.forEach((i, q) => (y[i] = clip(x[i] + d[q], lo[i], hi[i])))
      const ry = f(y), cy = ry.reduce((t, v) => t + v * v, 0)
      if (cy < cost) { better = true; mu = Math.max(mu / 4, 1e-4); if (cost - cy < cost * 1e-4) it = 99; x = y; r = ry; cost = cy } else mu *= 4
    }
    if (!better) break
  }
  return x
}

/** Finds slider values that give `photo` the look of `reference`. */
export function solve(photo: Pic, reference: Pic, transfer: Partial<Transfer> = {}, extras: Partial<Config> = {}, ignore: string[] = []): { config: Config; report: Report } {
  const w = { ...DEFAULT_TRANSFER, ...transfer }, src = sample(photo), ref = sample(reference), own = look(photo.scene ? apply(neutral(), src, true) : src), goal = look(ref), mono = isMono(ref)
  // The target sits part way between the two photos: the weights say how much of each trait is the edit rather than the scene.
  const tone = own.tone.map((v, i) => v + w.tone * (goal.tone[i] - v)), tint = [w.shadows_tint, w.midtones_tint, w.highlights_tint]
  const cast = own.casts.map((c, z) => c.map((v, k) => (mono ? goal.casts[z][k] * Math.max(tint[z], 0.8) : v + tint[z] * (goal.casts[z][k] - v))))
  const chroma = own.chroma.map((v, i) => v + w.saturation * (goal.chroma[i] - v))
  const zw = own.share.map((s, z) => Math.sqrt(clip(Math.sqrt(s * Math.max(goal.share[z], 0.02)), 0.02, 1)))
  const rest = [...PARAMS.map(([, lo, hi]) => -(lo + hi) / (hi - lo)), ...Array(8).fill(0)], reg = [...PARAMS.map((p) => p[3]), 1, 1, 1, 1, 1, 1, 1.3, 1.6]
  const residual = (x: number[]) => {
    const f = look(apply(toConfig(x, mono, {}), src, photo.scene))
    const out = f.tone.map((v, i) => (v - tone[i]) * 0.55)
    f.casts.forEach((c, z) => c.forEach((v, k) => out.push((v - cast[z][k]) * zw[z] * 1.5)))
    x.forEach((v, i) => out.push(reg[i] * (v - rest[i]) * 2.4))
    if (!mono) f.chroma.forEach((v, i) => out.push((v - chroma[i]) * 0.6))
    return out
  }
  const lo = Array(18).fill(-1), hi = Array(18).fill(1)
  lo[16] = lo[17] = -0.05
  const start = [...rest]; start[16] = start[17] = 0.03
  let cfg = toConfig(minimise(residual, start, lo, hi), mono, extras)
  if (!mono && w.colour_bands > 0) { // colours present in both pictures: nudge hue and strength
    const now = bandStats(apply(cfg, src, photo.scene)), want = bandStats(ref), hsl = structuredClone(cfg.hsl)
    BANDS.forEach(([n], i) => {
      if (ignore.includes(n) || Math.min(now[i].share, want[i].share) < 0.04) return
      const dh = ((want[i].hue - now[i].hue + 540) % 360) - 180
      hsl[n].hue = clip((dh * w.colour_bands) / 0.3, -45, 45)
      hsl[n].saturation = clip(Math.log(want[i].chroma / now[i].chroma) * 100 * w.colour_bands, -45, 45)
    })
    const trial = { ...cfg, hsl }
    if (distance(look(apply(trial, src, photo.scene)), goal) <= distance(look(apply(cfg, src, photo.scene)), goal) + 0.3) cfg = trial
  }
  cfg = tidy(cfg)
  const done = look(apply(cfg, src, photo.scene)), before = distance(own, goal), after = distance(done, goal), r1 = (v: number) => Math.round(v * 10) / 10
  return { config: cfg, report: { distance_before: r1(before), distance_after: r1(after), closer_pct: before > 0.5 ? Math.round(Math.max(0, 1 - after / before) * 100) : 0, explanations: explain(cfg, own, goal, done, mono), differences: differ(done, goal, mono) } }
}

function tidy(c: Config): Config {
  const o = structuredClone(c), n0 = (v: number) => Math.round(v) || 0
  for (const k of Object.keys(o) as (keyof Config)[]) if (typeof o[k] === 'number' && k !== 'version' && k !== 'grain_size') (o as unknown as Record<string, number>)[k] = k === 'exposure' ? (Math.abs(o.exposure) >= 0.04 ? Math.round(o.exposure * 100) / 100 : 0) : Math.abs(o[k] as number) >= 2 ? n0(o[k] as number) : 0
  for (const z of ZONES) { const g = o.grading[z]; g.hue = n0(g.hue) % 360; g.saturation = n0(g.saturation); if (g.saturation < 2) g.hue = g.saturation = 0 }
  for (const [n] of BANDS) for (const k of ['hue', 'saturation', 'luminance'] as const) o.hsl[n][k] = Math.abs(o.hsl[n][k]) >= 3 ? n0(o.hsl[n][k]) : 0
  const [a, b] = o.curves.rgb
  o.curves.rgb = [[0, a[1] >= 0.006 ? Math.round(a[1] * 1000) / 1000 : 0], [1, b[1] <= 0.994 ? Math.round(b[1] * 1000) / 1000 : 1]]
  return o
}

const hueName = (h: number) => ([[15, 'red'], [45, 'orange'], [70, 'yellow'], [160, 'green'], [200, 'teal'], [255, 'blue'], [290, 'purple'], [340, 'magenta'], [361, 'red']] as [number, string][]).find(([l]) => h % 360 < l)![1]
function castName([a, b]: [number, number]) {
  if (Math.hypot(a, b) < 2.5) return 'neutral'
  const fy = 81 / 116, inv = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787), x = inv(fy + a / 500) * 0.9505, y = inv(fy), z = inv(fy - b / 200) * 1.089
  const c = [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z].map((v) => { v = clip(v); return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055 })
  return hueName(hsv(c[0], c[1], c[2])[0])
}
const sg = (v: number) => (v > 0 ? '+' : '') + Math.round(v)

/** Reasons built from the measurements, so they always match the values on the sliders. */
function explain(c: Config, o: Look, r: Look, d: Look, mono: boolean) {
  const out: Report['explanations'] = [], add = (control: string, value: string, why: string) => out.push({ control, value, why }), t = (l: Look, i: number) => Math.round(l.tone[i]), span = (l: Look) => Math.round(l.tone[6] - l.tone[2])
  if (c.exposure) add('Exposure', `${c.exposure > 0 ? '+' : ''}${c.exposure.toFixed(2)} EV`, `Middle brightness: yours ${t(o, 4)}, reference ${t(r, 4)}, now ${t(d, 4)} (0 is black, 100 is white).`)
  if (c.contrast) add('Contrast', sg(c.contrast), `Spread between dark and bright tones: yours ${span(o)}, reference ${span(r)}, now ${span(d)}.`)
  if (c.highlights || c.whites) add('Highlights / Whites', `${sg(c.highlights)} / ${sg(c.whites)}`, `Bright tones: yours ${t(o, 6)}, reference ${t(r, 6)}, now ${t(d, 6)}.`)
  if (c.shadows || c.blacks) add('Shadows / Blacks', `${sg(c.shadows)} / ${sg(c.blacks)}`, `Dark tones: yours ${t(o, 2)}, reference ${t(r, 2)}, now ${t(d, 2)}.`)
  if (c.curves.rgb[0][1]) add('Black point', `${Math.round(c.curves.rgb[0][1] * 100)}%`, `Lifts pure black for a faded look. Deepest tone: yours ${t(o, 0)}, reference ${t(r, 0)}.`)
  if (c.curves.rgb[1][1] < 1) add('White point', `${Math.round(c.curves.rgb[1][1] * 100)}%`, `Holds back pure white. Brightest tone: yours ${t(o, 8)}, reference ${t(r, 8)}.`)
  if (c.temperature || c.tint) add('Temperature / Tint', `${sg(c.temperature)} / ${sg(c.tint)}`, `Midtone cast: yours ${castName(o.casts[1])}, reference ${castName(r.casts[1])}, now ${castName(d.casts[1])}.`)
  if (mono) add('Saturation', '-100', 'The reference is black and white.')
  else if (c.saturation || c.vibrance) add('Saturation / Vibrance', `${sg(c.saturation)} / ${sg(c.vibrance)}`, `Average colour strength: yours ${Math.round(o.chroma[0])}, reference ${Math.round(r.chroma[0])}, now ${Math.round(d.chroma[0])}.`)
  ZONES.forEach((z: Zone, i) => { const g = c.grading[z]; if (g.saturation) add(`${z[0].toUpperCase() + z.slice(1)} colour`, `${hueName(g.hue)}, ${g.saturation}`, `Cast in the ${z}: yours ${castName(o.casts[i])}, reference ${castName(r.casts[i])}, now ${castName(d.casts[i])}.${c.temperature ? ' Works together with Temperature.' : ''}`) })
  BANDS.forEach(([n]: [BandName, string]) => { const x = c.hsl[n]; if (x.hue || x.saturation) add(`${n[0].toUpperCase() + n.slice(1)} tones`, `hue ${sg(x.hue)}, sat ${sg(x.saturation)}`, `Both photos contain ${n}; this moves yours towards the reference's version of it.`) })
  return out
}
function differ(d: Look, r: Look, mono: boolean) {
  const out: string[] = []
  ;([[2, 'Dark tones'], [4, 'Midtones'], [6, 'Bright tones']] as [number, string][]).forEach(([i, n]) => { const v = d.tone[i] - r.tone[i]; if (Math.abs(v) > 5) out.push(`${n} are ${Math.round(Math.abs(v))} points ${v > 0 ? 'brighter' : 'darker'} than the reference.`) })
  ZONES.forEach((z, i) => { const a = d.casts[i], b = r.casts[i]; if (Math.min(d.share[i], r.share[i]) > 0.05 && Math.hypot(a[0] - b[0], a[1] - b[1]) > 5) out.push(castName(a) === castName(b) ? `The ${z} have a different strength of ${castName(a)} than the reference.` : `The ${z} lean ${castName(a)}; the reference leans ${castName(b)}.`) })
  const dc = d.chroma[0] - r.chroma[0]
  if (!mono && Math.abs(dc) > 5) out.push(`Colours are ${dc > 0 ? 'stronger' : 'softer'} overall than in the reference.`)
  return out
}
