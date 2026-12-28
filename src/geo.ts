/* Crop, straighten, perspective and lens correction, as one map from the finished picture back to the photo. Everything that is drawn or exported goes through it. */
import type { Pic } from './engine'

export type Rect = { x: number; y: number; w: number; h: number }
/** What a lens did, at steps from the middle (0) to the corner of the photo and a little beyond: where red, green and blue really are, and how much light was lost. */
export interface Profile { r: number[]; g: number[]; b: number[]; light: number[] }
export type LensFrom = 'camera' | 'list' | 'hand' | ''
export interface Lens { on: boolean; name: string; from: LensFrom; found: boolean; distortion: number; vignetting: number; fringing: number; profile: Profile | null; looked?: boolean }
export interface Geo { aspect: string; rect: Rect; angle: number; vertical: number; horizontal: number; turn: number; flip: boolean; lens: Lens }
/** flat: the photo as it was shot. whole: turned and corrected, before the crop. crop: the finished frame. */
export type Mode = 'flat' | 'whole' | 'crop'
export const WHOLE: Rect = { x: 0, y: 0, w: 1, h: 1 }, KNOTS = 33, REACH = 1.06
export const noLens = (): Lens => ({ on: false, name: '', from: '', found: false, distortion: 100, vignetting: 100, fringing: 100, profile: null })
export const plainGeo = (): Geo => ({ aspect: 'original', rect: WHOLE, angle: 0, vertical: 0, horizontal: 0, turn: 0, flip: false, lens: noLens() })
/** Name, width over height (0: the photo's own, -1: anything), and what it is for. */
export const ASPECTS: [string, string, number][] = [['original', 'Original', 0], ['free', 'Free', -1], ['4:5', '4:5 Post', 4 / 5], ['1:1', '1:1 Square', 1], ['9:16', '9:16 Reel', 9 / 16], ['3:2', '3:2', 3 / 2], ['2:3', '2:3', 2 / 3], ['16:9', '16:9', 16 / 9]]
export const boxRatio = (r: number, g: Geo) => (g.turn % 2 ? 1 / r : r)
export const lensOn = (g: Geo) => g.lens.on && !!g.lens.profile
const bends = (g: Geo) => lensOn(g) && !!(g.lens.distortion || g.lens.fringing)
export const lightOn = (g: Geo) => lensOn(g) && g.lens.vignetting !== 0
export const isTurned = (g: Geo) => !!(g.angle || g.vertical || g.horizontal || g.turn || g.flip)
export const isCropped = (g: Geo) => g.rect.w < 0.9995 || g.rect.h < 0.9995
/** False when the picture in this mode is the photo itself. */
export const changes = (g: Geo, m: Mode) => lightOn(g) || (m !== 'flat' && (isTurned(g) || bends(g) || (m === 'crop' && isCropped(g))))

/** The largest frame of a shape, around the middle of the one before. */
export function fitRect(aspect: number, box: number, was: Rect = WHOLE): Rect {
  const k = aspect / box, w = Math.min(1, k), h = Math.min(1, 1 / k), cx = was.x + was.w / 2, cy = was.y + was.h / 2
  return { w, h, x: Math.min(1 - w, Math.max(0, cx - w / 2)), y: Math.min(1 - h, Math.max(0, cy - h / 2)) }
}
const read = (t: number[], r: number) => { const f = Math.min(KNOTS - 1.0001, (r / REACH) * (KNOTS - 1)), i = f | 0; return t[i] + (t[i + 1] - t[i]) * (f - i) }

/** From a point of the finished frame (0..1) to x, y of the file for green, and the factors for red and blue around the middle. */
function mapper(g: Geo, r: number, s: number) {
  const R = boxRatio(r, g), a = (g.angle * Math.PI) / 180, c = Math.cos(a) / s, n = Math.sin(a) / s, pv = (g.vertical / 100) * 0.55, ph = ((g.horizontal / 100) * 0.55) / R, q = 4 / (r * r + 1), L = bends(g) ? g.lens : null, p = L?.profile, kd = (L?.distortion ?? 0) / 100, kf = (L?.fringing ?? 0) / 100
  return (u: number, v: number, o: Float64Array) => {
    const x0 = (u - 0.5) * R, y0 = v - 0.5; let x = x0 * c + y0 * n, y = y0 * c - x0 * n
    const d = 1 + pv * y + ph * x; x /= d; y /= d
    for (let t = 0; t < g.turn; t++) { const z = x; x = y; y = -z }
    if (g.flip) x = -x
    if (p) { const e = Math.sqrt((x * x + y * y) * q), m = read(p.g, e), f = 1 + (m - 1) * kd; x *= f; y *= f; o[2] = 1 + (read(p.r, e) / m - 1) * kf; o[3] = 1 + (read(p.b, e) / m - 1) * kf }
    o[0] = x / r + 0.5; o[1] = y + 0.5
  }
}
/** How much to enlarge so that no empty corner shows. With a lens correction it may also be a little less than 1, which keeps all of the picture there is. */
export function cover(g: Geo, r: number) {
  const free = bends(g)
  if (!g.angle && !g.vertical && !g.horizontal && !free) return 1
  const o = new Float64Array(4), ok = (s: number) => { const m = mapper(g, r, s); for (let i = 0; i <= 12; i++) for (const [u, v] of [[i / 12, 0], [i / 12, 1], [0, i / 12], [1, i / 12]]) { m(u, v, o); if (!(o[0] >= -1e-6 && o[0] <= 1 + 1e-6 && o[1] >= -1e-6 && o[1] <= 1 + 1e-6)) return false } return true }
  let lo = free ? 0.7 : 1, hi = 5
  if (ok(lo)) return lo
  for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m }
  return hi
}
/** Pixels of the finished picture: as many as the photo really has there. */
export function outSize(w: number, h: number, g: Geo, m: Mode = 'crop'): [number, number] {
  if (m === 'flat') return [w, h]
  const s = Math.max(1, cover(g, w / h)), [W, H] = g.turn % 2 ? [h, w] : [w, h], r = m === 'crop' ? g.rect : WHOLE
  return [Math.max(1, Math.round((W * r.w) / s)), Math.max(1, Math.round((H * r.h) / s))]
}

/** Gives back the light a lens lost towards the corners. It works on the photo before any edit, as light should. */
export function brighten(p: Pic, g: Geo): Pic {
  if (!lightOn(g)) return p
  const { width: w, height: h, data: s } = p, t = g.lens.profile!.light, k = g.lens.vignetting / 100, out = p.scene ? new Uint16Array(s.length) : new Uint8ClampedArray(s.length), top = p.scene ? 65535 : 255, R = Math.hypot(w, h) / 2
  const f = Float32Array.from({ length: 1025 }, (_, i) => Math.max(0.05, 1 + (read(t, i / 1024) - 1) * k) ** (1 / 2.2))
  for (let y = 0, q = 0; y < h; y++) { const dy = (y + 0.5 - h / 2) / R; for (let x = 0; x < w; x++, q += 4) { const dx = (x + 0.5 - w / 2) / R, m = f[(Math.sqrt(dx * dx + dy * dy) * 1024) | 0]; out[q] = Math.min(top, s[q] * m); out[q + 1] = Math.min(top, s[q + 1] * m); out[q + 2] = Math.min(top, s[q + 2] * m); out[q + 3] = s[q + 3] } }
  return { data: out, width: w, height: h, scene: p.scene }
}

/** Draws the frame from a finished 8-bit picture. `fine` keeps more detail and takes longer: it is for files. */
export function warp(p: Pic, g: Geo, m: Mode, fine = false): Pic {
  if (m === 'flat' || (!isTurned(g) && !bends(g) && (m === 'whole' || !isCropped(g)))) return p
  const { width: sw, height: sh } = p, s = p.data, r = sw / sh, rect = m === 'crop' ? g.rect : WHOLE, [W, H] = outSize(sw, sh, g, m), d = new Uint8ClampedArray(W * H * 4)
  if (!isTurned(g) && !bends(g)) { // only a crop: the pixels stay as they are
    const x0 = Math.min(sw - W, Math.round(rect.x * sw)), y0 = Math.min(sh - H, Math.round(rect.y * sh))
    for (let y = 0; y < H; y++) d.set(s.subarray(((y + y0) * sw + x0) * 4, ((y + y0) * sw + x0 + W) * 4), y * W * 4)
    return { data: d, width: W, height: H }
  }
  const map = mapper(g, r, cover(g, r)), o = new Float64Array(4), split = bends(g) && g.lens.fringing !== 0, smooth = fine && !!(g.angle || g.vertical || g.horizontal || bends(g))
  o[2] = o[3] = 1
  const linear = (x: number, y: number, k: number) => { x = x < 0 ? 0 : x > sw - 1.001 ? sw - 1.001 : x; y = y < 0 ? 0 : y > sh - 1.001 ? sh - 1.001 : y; const a = x | 0, b = y | 0, u = x - a, v = y - b, i = (b * sw + a) * 4 + k, j = i + sw * 4; return (s[i] * (1 - u) + s[i + 4] * u) * (1 - v) + (s[j] * (1 - u) + s[j + 4] * u) * v }
  const wx = new Float64Array(4), wy = new Float64Array(4)
  const cubic = (x: number, y: number, k: number) => {
    const a = Math.floor(x), b = Math.floor(y)
    if (a < 1 || b < 1 || a > sw - 3 || b > sh - 3) return linear(x, y, k)
    const u = x - a, v = y - b
    wx[0] = u * (-0.5 + u * (1 - 0.5 * u)); wx[1] = 1 + u * u * (1.5 * u - 2.5); wx[2] = u * (0.5 + u * (2 - 1.5 * u)); wx[3] = u * u * (0.5 * u - 0.5)
    wy[0] = v * (-0.5 + v * (1 - 0.5 * v)); wy[1] = 1 + v * v * (1.5 * v - 2.5); wy[2] = v * (0.5 + v * (2 - 1.5 * v)); wy[3] = v * v * (0.5 * v - 0.5)
    let t = 0
    for (let j = 0, i = ((b - 1) * sw + a - 1) * 4 + k; j < 4; j++, i += sw * 4) t += wy[j] * (s[i] * wx[0] + s[i + 4] * wx[1] + s[i + 8] * wx[2] + s[i + 12] * wx[3])
    return t
  }
  const at = smooth ? cubic : linear, cx = sw / 2 - 0.5, cy = sh / 2 - 0.5
  for (let j = 0, i = 0; j < H; j++) for (let e = 0; e < W; e++, i += 4) {
    map(rect.x + ((e + 0.5) / W) * rect.w, rect.y + ((j + 0.5) / H) * rect.h, o)
    const x = o[0] * sw - 0.5, y = o[1] * sh - 0.5
    d[i + 1] = at(x, y, 1)
    if (split) { d[i] = at(cx + (x - cx) * o[2], cy + (y - cy) * o[2], 0); d[i + 2] = at(cx + (x - cx) * o[3], cy + (y - cy) * o[3], 2) } else { d[i] = at(x, y, 0); d[i + 2] = at(x, y, 2) }
    d[i + 3] = 255
  }
  return { data: d, width: W, height: H }
}
