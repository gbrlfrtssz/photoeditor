/* Colour harmony: the colours of a picture are pulled towards the lines of a colour wheel, and those far from every line lose strength.
   After "Color Harmonization" (Cohen-Or and others, 2006), with one difference: nothing jumps from one line to another, so a video does not flicker.
   It is the last step of `toneColour` in engine.ts, so photos, videos, looks and .cube files all get it. */
import type { Harmony, HarmonyName } from './types'

export const HARMONIES: [HarmonyName, string, number[], number][] = [ // name, label, lines, and which one the shadows lean to (degrees from the main colour)
  ['mono', 'Monochromatic', [0], 0], ['analogous', 'Analogous', [-30, 0, 30], 30], ['complementary', 'Complementary', [0, 180], 180],
  ['split', 'Split complementary', [0, 150, 210], 180], ['triad', 'Triad', [0, 120, 240], 240], ['square', 'Square', [0, 90, 180, 270], 180]]
export const newHarmony = (type: HarmonyName, hue: number): Harmony => ({ type, hue, amount: 70, skin: true })
const mod = (h: number) => ((h % 360) + 360) % 360
const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b
export function hsv(r: number, g: number, b: number): [number, number, number] {
  const m = Math.max(r, g, b), d = m - Math.min(r, g, b)
  return d < 1e-6 ? [0, 0, m] : [m === r ? mod(((g - b) / d) * 60) : m === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60, d / m, m]
}
const ramp = (n: number, h: number, s: number, v: number) => { const k = (n + h / 60) % 6; return v * (1 - s * clamp(Math.min(k, 4 - k))) }

/** The lines of a wheel in degrees, each with half the way to the next line on both sides. */
export function lines(h: Harmony) {
  const a = HARMONIES.find((x) => x[0] === h.type)![2].map((o) => mod(h.hue + o)).sort((x, y) => x - y), n = a.length
  return a.map((at, i) => ({ at, up: n === 1 ? 180 : mod(a[(i + 1) % n] - at) / 2, down: n === 1 ? 180 : mod(at - a[(i + n - 1) % n]) / 2 }))
}

/** The change for one colour, 0..1, written over the values at `o`. Brightness stays as it was. */
export function harmonise(h: Harmony) {
  const L = lines(h), k = h.amount / 100, pure = (x: number) => { const c = [ramp(5, x, 1, 1), ramp(3, x, 1, 1), ramp(1, x, 1, 1)], l = luma(c[0], c[1], c[2]); return c.map((v) => v - l) }
  const main = pure(mod(h.hue)), dark = pure(mod(h.hue + HARMONIES.find((x) => x[0] === h.type)![3])), fade = Math.min(1, 1.3 * k), c = [0, 0, 0]
  return (out: { [i: number]: number }, o: number) => {
    const r = out[o], g = out[o + 1], b = out[o + 2], [hue, s, v] = hsv(r, g, b), l = luma(r, g, b)
    let d = 999, near = L[0]
    for (const x of L) { const q = mod(hue - x.at + 180) - 180; if (Math.abs(q) < Math.abs(d)) { d = q; near = x } }
    const half = d > 0 ? near.up : near.down, left = half * (Math.abs(d) / half) ** (1 + 3 * k), to = mod(near.at + Math.sign(d) * left)
    c[0] = ramp(5, to, s, v); c[1] = ramp(3, to, s, v); c[2] = ramp(1, to, s, v)
    const was = luma(c[0], c[1], c[2]), keep = 1 - fade * smooth(18, 60, left), w = smooth(0.15, 0.85, l), t = 0.09 * k * (1 - s) * smooth(0, 0.12, l) * (1 - smooth(0.9, 1, l))
    for (let i = 0; i < 3; i++) c[i] = l + (c[i] - was) * keep + t * (dark[i] * (1 - w) + main[i] * w)
    const hi = Math.max(c[0], c[1], c[2]) // back inside what a screen can show, towards grey and not towards another colour
    if (hi > 1) for (let i = 0; i < 3; i++) c[i] = l + ((c[i] - l) * (1 - l)) / (hi - l)
    const lo = Math.min(c[0], c[1], c[2])
    if (lo < 0) for (let i = 0; i < 3; i++) c[i] = l + ((c[i] - l) * l) / (l - lo)
    // Skin is told by its colour alone. It fades back to what it was, never through another hue.
    const safe = h.skin ? 0.85 * smooth(0, 10, hue) * (1 - smooth(38, 50, hue)) * smooth(0.1, 0.2, s) * (1 - smooth(0.68, 0.85, s)) * smooth(0.2, 0.35, v) : 0
    out[o] = clamp(c[0] + (r - c[0]) * safe); out[o + 1] = clamp(c[1] + (g - c[1]) * safe); out[o + 2] = clamp(c[2] + (b - c[2]) * safe)
  }
}

/** The hue that covers most of a picture, weighed by how strong it is. */
export function mainHue(px: number[][]) {
  const bins = new Float32Array(72)
  for (const p of px) { const [h, s, v] = hsv(p[0], p[1], p[2]); bins[Math.floor(h / 5) % 72] += s * v }
  let best = 0, at = 42
  for (let i = 0; i < 72; i++) { let n = 0; for (let j = -3; j <= 3; j++) n += bins[(i + j + 72) % 72] * (4 - Math.abs(j)); if (n > best) { best = n; at = i } }
  return at * 5 + 2
}
