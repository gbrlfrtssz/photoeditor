/* Developing real RAW data. A "scene" picture keeps the light the sensor measured, before any tone curve:
   Uint16 values, encoded with gamma 2.2, where SCENE_WHITE is the white of a normal exposure and everything above it is highlight headroom.
   Exposure, white balance and highlight recovery work on that light; then the base tone below makes a Provia-like picture for films and the other sliders. */
import { neutral, spline } from './config'
import { filmColour, luma, smooth, toneColour, type Pic } from './engine'
import type { Config, Point } from './types'

export const SCENE_WHITE = 32767
const TOP = 65535 / SCENE_WHITE

/** Fitted to an X-T4 photo of a colour chart, shot in Provia: scene light in, screen value out. Both gamma encoded. */
const BASE: Point[] = [[0, 0], [0.06, 0.022], [0.12, 0.046], [0.18, 0.083], [0.25, 0.15], [0.33, 0.265], [0.42, 0.395], [0.52, 0.525], [0.63, 0.655], [0.75, 0.765], [0.9, 0.87], [1.1, 0.945], [1.37, 0.985], [1.8, 1]]
const curve = spline(BASE), FINE = 2048
let table: Float32Array | null = null
export function baseTone(v: number) {
  if (v <= 0) return 0
  if (v >= 1.8) return 1
  table ??= Float32Array.from({ length: FINE + 2 }, (_, i) => curve((i / FINE) * 1.8))
  const f = (v / 1.8) * FINE, i = f | 0
  return table[i] + (table[i + 1] - table[i]) * (f - i)
}

let back: Float32Array | null = null
/** The other way: from a screen value 0..255 to the scene value that looks like it. */
export function unTone() {
  return (back ??= Float32Array.from({ length: 256 }, (_, i) => { let a = 0, b = 1.37; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (baseTone(m) * 255 < i) a = m; else b = m } return b * SCENE_WHITE }))
}

/** The whole edit for one scene colour (1 = SCENE_WHITE). Writes a screen colour, 0..1. */
export function sceneLook(c: Config) {
  const t = c.temperature / 100, m = c.tint / 100, raw = [(1 + 0.35 * t) * (1 + 0.1 * m), 1 - 0.3 * m, (1 - 0.35 * t) * (1 + 0.1 * m)]
  const n = luma(raw[0], raw[1], raw[2]), gain = raw.map((v) => ((v / n) * 2 ** c.exposure) ** (1 / 2.2))
  // Pulling highlights or whites down brings back light above white. Both together still never reverse the order of tones.
  const hi = (Math.max(0, -c.highlights) / 100) * 0.42, wh = (Math.max(0, -c.whites) / 100) * 0.3
  // Shadows: the first 30 act on the screen tones, as recipes expect. Beyond that the shadows get real light, up to two stops, so their detail keeps its shape.
  const lift = (Math.max(0, c.shadows - 30) / 70) * 2 * (Math.LN2 / 2.2)
  const film = c.film === 'none' || !c.film_amount ? null : filmColour(c.film), k = c.film_amount / 100, x = [0, 0, 0]
  const post = toneColour({ ...c, exposure: 0, temperature: 0, tint: 0, highlights: Math.max(0, c.highlights), whites: Math.max(0, c.whites), shadows: Math.min(30, c.shadows) })
  return (r: number, g: number, b: number, out: { [i: number]: number }, o: number) => {
    r *= gain[0]; g *= gain[1]; b *= gain[2]
    if (hi || wh) {
      const l = luma(r, g, b), s = l > 0.4 ? (l - hi * smooth(0.4, 1.35, l) - wh * smooth(0.75, 1.7, l)) / l : 1
      r *= s; g *= s; b *= s
    }
    if (lift) { const s = Math.exp(lift * (1 - smooth(0.12, 0.8, luma(r, g, b)))); r *= s; g *= s; b *= s }
    r = x[0] = baseTone(r); g = x[1] = baseTone(g); b = x[2] = baseTone(b)
    if (film) { film(x); r += (x[0] - r) * k; g += (x[1] - g) * k; b += (x[2] - b) * k }
    post(r, g, b, out, o)
  }
}

// Table steps: fine up to white, where tones are close together on screen, coarser in the headroom above it.
const LOW = 38, HIGH = 9, N = LOW + HIGH + 1
const node = (i: number) => (i <= LOW ? i / LOW : 1 + ((i - LOW) / HIGH) * (TOP - 1))
const tables = new Map<string, Float32Array>()
let place: Float32Array | null = null

/** Turns a scene picture into the 8-bit picture for the screen or the file. */
export function develop(p: Pic, c: Config): Pic {
  const { data: s, width, height } = p, d = new Uint8ClampedArray(s.length), f = sceneLook(c)
  if (width * height < N ** 3) {
    const o = [0, 0, 0]
    for (let q = 0; q < s.length; q += 4) { f(s[q] / SCENE_WHITE, s[q + 1] / SCENE_WHITE, s[q + 2] / SCENE_WHITE, o, 0); d[q] = o[0] * 255; d[q + 1] = o[1] * 255; d[q + 2] = o[2] * 255; d[q + 3] = 255 }
    return { data: d, width, height }
  }
  const key = JSON.stringify({ ...c, clarity: 0, texture: 0, dehaze: 0, sharpness: 0, noise_reduction: 0, vignette: 0, grain: 0, grain_size: 0, masks: [], glow: 0 })
  let t = tables.get(key)
  if (!t) {
    t = new Float32Array(N ** 3 * 3)
    for (let b = 0, o = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++, o += 3) f(node(r), node(g), node(b), t, o)
    for (let i = 0; i < t.length; i++) t[i] *= 255
    if (tables.size > 7) tables.delete(tables.keys().next().value!)
    tables.set(key, t)
  }
  place ??= Float32Array.from({ length: 65536 }, (_, i) => { const v = i / SCENE_WHITE; return Math.min(N - 1.0001, v <= 1 ? v * LOW : LOW + ((v - 1) / (TOP - 1)) * HIGH) })
  const G = N * 3, B = N * N * 3
  for (let q = 0; q < s.length; q += 4) {
    const fr = place[s[q]], fg = place[s[q + 1]], fb = place[s[q + 2]], ir = fr | 0, ig = fg | 0, ib = fb | 0, a = fr - ir, e = fg - ig, h = fb - ib, o = ib * B + ig * G + ir * 3
    const w0 = (1 - a) * (1 - e) * (1 - h), w1 = a * (1 - e) * (1 - h), w2 = (1 - a) * e * (1 - h), w3 = a * e * (1 - h), w4 = (1 - a) * (1 - e) * h, w5 = a * (1 - e) * h, w6 = (1 - a) * e * h, w7 = a * e * h
    for (let j = 0; j < 3; j++) { const z = o + j; d[q + j] = t[z] * w0 + t[z + 3] * w1 + t[z + G] * w2 + t[z + G + 3] * w3 + t[z + B] * w4 + t[z + B + 3] * w5 + t[z + B + G] * w6 + t[z + B + G + 3] * w7 }
    d[q + 3] = 255
  }
  return { data: d, width, height }
}

/** A mask's sliders are added to the global ones and developed from the sensor data, so a mask can recover highlights too. */
export function withMask(c: Config, adjust: Partial<Record<string, number>>): Config {
  const o = { ...c } as unknown as Record<string, number>
  for (const [k, v] of Object.entries(adjust)) if (k !== 'glow') o[k] = k === 'exposure' ? o[k] + v! : Math.max(-100, Math.min(100, o[k] + v!))
  return { ...(o as unknown as Config), masks: [] }
}
export const seen = (p: Pic): Pic => (p.scene ? develop(p, neutral()) : p)
