/* Glow: light that scatters, as in a diffusion filter, a lens or film. Not a blur of the photo.
   1. The bright parts are found by brightness and threshold, in linear light; a RAW also says how far above white they really were.
   2. That light alone spreads, at two or three widths at once, on a small copy. The photo itself is never blurred.
   3. It is added to the full-size photo in linear light, held back where the photo is close to white.
   Runs after tone, colour and masks and before vignette and grain, so the grain stays crisp on top. Widths are fractions of the
   long edge and the light is measured at the preview's size, so the preview and the export match. */
import { gauss, luma, maskAlpha, resize, smooth, type Pic } from './engine'
import { SCENE_WHITE, seen } from './scene'
import type { Config } from './types'

const WORK = 1600, GRID = 800
const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2)
/** Linear light back to 0..255, through a table on the square root, where the curve is almost straight. */
const N = 4096, OUT = Float32Array.from({ length: N + 2 }, (_, i) => 255 * (i / N) ** (2 / 2.2))
const screen = (v: number) => { if (v >= 1) return 255; if (v <= 0) return 0; const f = Math.sqrt(v) * N, i = f | 0; return OUT[i] + (OUT[i + 1] - OUT[i]) * (f - i) }

/** Per pixel, how much light is let go (`give`) and how much may land (`take`), from the masks. Null when no mask touches it. */
function weights(src: Pic, c: Config) {
  const start = c.glow.where === 'all' ? 1 : 0, on = c.masks.filter((m) => m.on && (m.amount ?? 100) > 0)
  if (!on.some((m) => m.adjust.glow)) return null
  const n = src.width * src.height, give = new Float32Array(n).fill(start), take = new Float32Array(n).fill(1), view = on.some((m) => m.type === 'colour' || m.range[0] > 0 || m.range[1] < 100) ? seen(src) : src
  for (const m of on) {
    const g = ((m.adjust.glow ?? 0) / 100) * ((m.amount ?? 100) / 100), up = Math.max(0, g), down = Math.min(0, g)
    if (!g && !m.cover) continue
    const a = maskAlpha(view, m)
    for (let i = 0; i < n; i++) if (a[i] > 0.002) {
      give[i] += (m.cover ? start + up - give[i] : up) * a[i]
      take[i] += (m.cover ? 1 + down - take[i] : take[i] * down) * a[i]
    }
  }
  return { give, take }
}

/** The colour of the halo in film: from amber over orange to red. */
function filmTint(warmth: number) {
  const t = warmth / 100, mid = [1, 0.25, 0.05], end = t < 0 ? [1, 0.56, 0.12] : [1, 0.07, 0.025], k = Math.abs(t)
  return mid.map((v, i) => v + (end[i] - v) * k)
}

/** `p` is the finished colour of the photo, `src` what it was made from. Neither is changed. */
export function glow(p: Pic, src: Pic, c: Config): Pic {
  const s = c.glow[c.glow.mode], mode = c.glow.mode, film = mode === 'halation', mist = mode === 'diffusion', power = s.amount / 100, show = s.opacity / 100
  if (!c.glow.on || !power || !show) return p
  const mask = weights(src, c)
  if (!mask && c.glow.where === 'masks') return p
  const { width: w, height: h } = p, d = p.data

  // 1. How much each brightness gives off. The threshold is the darkest that glows; the range says how soon above it a tone glows fully.
  const low = (s.threshold / 100) * 0.97, full = low + 0.015 + (1 - low) * (1 - s.range / 100) * 0.97
  const gate = Float32Array.from({ length: 256 }, (_, i) => smooth(low, full, i / 255))
  // White on screen stands for light that was brighter than white, so it gives off more.
  const extra = (mist ? 0.5 : film ? 3 : 2.5), lift = Float32Array.from({ length: 256 }, (_, i) => extra * smooth(0.86, 1, i / 255) ** 2)
  const sm = resize(p, WORK), sw = sm.width, sh = sm.height, q8 = sm.data, scene = src.scene ? resize(src, WORK).data : null, stops = 2 ** c.exposure
  // Letting the light leave a mask: the mask then says where light comes from, not only where it lands.
  const from = mask && c.glow.spill ? (sw === w && sh === h ? mask : weights(resize(src, WORK), c)!).give : null
  const f = Math.max(1, Math.ceil(Math.max(sw, sh) / GRID)), gw = Math.ceil(sw / f), gh = Math.ceil(sh / f), light = [0, 1, 2].map(() => new Float32Array(gw * gh)), count = new Float32Array(gw * gh)
  let any = false
  for (let y = 0, i = 0; y < sh; y++) for (let x = 0; x < sw; x++, i++) {
    const q = i * 4, r = q8[q], g = q8[q + 1], b = q8[q + 2], top = r > g ? (r > b ? r : b) : g > b ? g : b, key = (mist ? luma(r, g, b) : 0.7 * top + 0.3 * luma(r, g, b)) | 0, o = ((y / f) | 0) * gw + ((x / f) | 0)
    count[o]++
    let k = gate[key]
    if (!k) continue
    let more = lift[key]
    if (scene && more) more *= Math.min(2.2, Math.max(0.35, (luma(scene[q], scene[q + 1], scene[q + 2]) / SCENE_WHITE) ** 2.2 * stops * 0.7))
    k *= 1 + more
    if (from) k *= from[i]
    if (!k) continue
    any = true
    light[0][o] += LIN[r] * k; light[1][o] += LIN[g] * k; light[2][o] += LIN[b] * k
  }
  if (!any) return p
  for (let i = 0; i < count.length; i++) { light[0][i] /= count[i]; light[1][i] /= count[i]; light[2][i] /= count[i] }

  // 2. A core and one or two wider veils. Film halos hug the light and take no colour from it, so one channel is enough.
  const sp = s.spread / 100, core = 0.0015 * 30 ** (s.radius / 100), unit = Math.max(gw, gh)
  const veils = (film ? [[1, 1 - 0.5 * sp], [1 + 3.5 * sp, 0.5 * sp]] : [[1, 1 - 0.75 * sp], [1 + 2.5 * sp, 0.15 + 0.25 * sp], [1 + 9 * sp, 0.5 * sp]]).filter((v) => v[1] > 0.01), sum = veils.reduce((t, v) => t + v[1], 0)
  const spread = (a: Float32Array) => {
    const out = new Float32Array(a.length)
    for (const [k, v] of veils) { const b = gauss(a, gw, gh, Math.max(1, Math.min(0.16, core * k) * unit)); for (let i = 0; i < out.length; i++) out[i] += (b[i] * v) / sum }
    return out
  }
  const gain = power * (1 + 0.7 * sp) * (film ? 5 : mist ? 1 : 2), map = new Float32Array(gw * gh * 3), sat = s.saturation / 100
  if (film) {
    const one = new Float32Array(gw * gh)
    for (let i = 0; i < one.length; i++) one[i] = 0.55 * light[0][i] + 0.35 * light[1][i] + 0.1 * light[2][i]
    const m = spread(one), t = filmTint(s.warmth), l = luma(t[0], t[1], t[2]), tint = t.map((v) => Math.max(0, l + (v - l) * sat))
    for (let i = 0; i < m.length; i++) for (let j = 0; j < 3; j++) map[i * 3 + j] = m[i] * tint[j] * gain
  } else {
    const a = light.map(spread), t = s.warmth / 100, warm = [1 + 0.4 * t, 1 + 0.02 * t, 1 - 0.5 * t], n = luma(warm[0], warm[1], warm[2])
    for (let i = 0; i < gw * gh; i++) {
      const r = a[0][i], g = a[1][i], b = a[2][i], l = luma(r, g, b)
      map[i * 3] = (Math.max(0, l + (r - l) * sat) * warm[0] * gain) / n; map[i * 3 + 1] = (Math.max(0, l + (g - l) * sat) * warm[1] * gain) / n; map[i * 3 + 2] = (Math.max(0, l + (b - l) * sat) * warm[2] * gain) / n
    }
  }

  // 3. Onto the photo at its own size. The small map is read through a smooth quadratic, so no grid shows in a large export.
  const out = new Uint8ClampedArray(d), guard = s.protect / 100, row = new Float32Array(gw * 3), v = [0, 0, 0], lost = mist ? Math.min(0.85, 0.6 * power) : 0
  const xs = new Int32Array(w * 3), xw = new Float32Array(w * 3), room = Float32Array.from({ length: 256 }, (_, i) => 1 - guard * LIN[i])
  const taps = (t: number, n: number, at: Int32Array | number[], wt: Float32Array | number[], o: number) => {
    const c0 = Math.floor(t), e = t - c0 - 0.5, lim = (k: number) => (k < 0 ? 0 : k > n - 1 ? n - 1 : k)
    at[o] = lim(c0 - 1); at[o + 1] = lim(c0); at[o + 2] = lim(c0 + 1); wt[o] = 0.5 * (0.5 - e) ** 2; wt[o + 1] = 0.75 - e * e; wt[o + 2] = 0.5 * (0.5 + e) ** 2
  }
  for (let x = 0; x < w; x++) { taps(((x + 0.5) * sw) / w / f, gw, xs, xw, x * 3); xs[x * 3] *= 3; xs[x * 3 + 1] *= 3; xs[x * 3 + 2] *= 3 }
  const ys = [0, 0, 0], yw = [0, 0, 0]
  for (let y = 0, i = 0; y < h; y++) {
    taps(((y + 0.5) * sh) / h / f, gh, ys, yw, 0)
    for (let k = 0, a = ys[0] * gw * 3, b = ys[1] * gw * 3, e = ys[2] * gw * 3; k < row.length; k++) row[k] = map[a + k] * yw[0] + map[b + k] * yw[1] + map[e + k] * yw[2]
    for (let x = 0; x < w; x++, i++) {
      const force = mask ? (c.glow.spill ? 1 : mask.give[i]) * mask.take[i] : 1
      if (force <= 0) continue
      const t = x * 3, a = xs[t], b = xs[t + 1], e = xs[t + 2], wa = xw[t], wb = xw[t + 1], we = xw[t + 2]
      v[0] = row[a] * wa + row[b] * wb + row[e] * we; v[1] = row[a + 1] * wa + row[b + 1] * wb + row[e + 1] * we; v[2] = row[a + 2] * wa + row[b + 2] * wb + row[e + 2] * we
      const q = i * 4, r8 = d[q], g8 = d[q + 1], b8 = d[q + 2], top = r8 > g8 ? (r8 > b8 ? r8 : b8) : g8 > b8 ? g8 : b8
      let k = force, keep = 1
      const key = (mist ? luma(r8, g8, b8) : 0.7 * top + 0.3 * luma(r8, g8, b8)) | 0
      const here = luma(LIN[r8], LIN[g8], LIN[b8])
      if (film) { // a halo shows where the photo is darker than the light beside it, and not on the light itself
        k *= (v[0] / (v[0] + 1.2 * here + 1e-6)) ** 2 * (1 - 0.85 * gate[key])
      } else if (mist) keep = 1 - Math.min(0.9, lost * force) * gate[key] // what a diffusion filter scatters is taken from the light it came from
      else { const near = luma(v[0], v[1], v[2]); k *= near / (near + 0.7 * here + 1e-6) } // light spills into darker places; an evenly bright sky keeps its tone
      const peak = Math.max(v[0], v[1], v[2]) * k, soft = room[top] / (1 + guard * peak) // never turns the order of two tones around
      for (let j = 0; j < 3; j++) {
        const was = LIN[d[q + j]], net = v[j] * k - was * (1 - keep), now = screen(was + (net > 0 ? net * soft : net) * show), by = now - d[q + j]
        // A little noise below one step of brightness keeps wide, faint glows from showing bands.
        if (by > 0.3 || by < -0.3) { let z = Math.imul(i * 3 + j + 1, 0x9e3779b1); z ^= z >>> 15; z = Math.imul(z, 0x85ebca6b); out[q + j] = now + ((z >>> 8) / 16777216 - 0.5) * 0.9 }
      }
    }
  }
  return { data: out, width: w, height: h }
}
