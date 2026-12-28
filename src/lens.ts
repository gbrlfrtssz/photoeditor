/* What is known about lenses: Fujifilm cameras write their own correction into every RAF; for the rest there is the Lensfun database. */
import { KNOTS, noLens, REACH, type Lens, type Profile } from './geo'
import { script } from './ai/net'
import type { Shot as Taken } from './exif'

const steps = Array.from({ length: KNOTS }, (_, i) => (i / (KNOTS - 1)) * REACH), tidy = (v: number) => Number(v.toFixed(6))
const along = (x: number[], y: number[], v: number) => { if (v <= x[0]) return y[0]; let i = 1; while (i < x.length - 1 && v > x[i]) i++; return y[i - 1] + ((y[i] - y[i - 1]) * (v - x[i - 1])) / (x[i] - x[i - 1] || 1) }

/** The camera's own numbers, from the raw part of a RAF. The meaning of the tags follows darktable. */
export async function fromRaf(file: Blob): Promise<Profile | null> {
  try {
    const head = new DataView(await file.slice(0, 160).arrayBuffer()), at = head.getUint32(100), b = await file.slice(at, at + 262144).arrayBuffer(), d = new DataView(b), le = d.getUint16(0) === 0x4949
    if (!le && d.getUint16(0) !== 0x4d4d) return null
    const u16 = (o: number) => d.getUint16(o, le), u32 = (o: number) => d.getUint32(o, le), list: Record<number, number[]> = {}
    const ifd = (o: number) => { for (let i = 0, n = u16(o); i < n; i++) { const e = o + 2 + i * 12, tag = u16(e), type = u16(e + 2), c = u32(e + 4); if (tag === 0xf000) ifd(u32(e + 8)); else if (type === 10 && c < 64) { const p = u32(e + 8); list[tag] = Array.from({ length: c }, (_, k) => d.getInt32(p + k * 8, le) / (d.getInt32(p + k * 8 + 4, le) || 1)) } } }
    ifd(u32(4))
    const D = list[0xf00b], C = list[0xf00f], V = list[0xf010]
    if (!D || !V) return null
    const n = D.length === 19 ? 9 : D.length === 23 ? 11 : 0
    if (!n || V.length !== D.length) return null
    const x = D.slice(1, 1 + n), bend = D.slice(1 + n).map((v) => 1 + v / 100), dark = V.slice(1 + n).map((v) => (v / V[1 + n]) ** 2), old = n === 11
    const red = !C ? x.map(() => 0) : old ? [0, ...C.slice(11, 21)] : C.slice(10, 19), blue = !C ? x.map(() => 0) : old ? [0, ...C.slice(21, 31)] : C.slice(19, 28)
    if (x.some((v, i) => i && !(v > x[i - 1])) || [...bend, ...dark, ...red, ...blue].some((v) => !Number.isFinite(v)) || red.length !== n || blue.length !== n) return null
    const g = steps.map((r) => along(x, bend, r))
    return { g: g.map(tidy), r: steps.map((r, i) => tidy(g[i] * (1 + along(x, red, r)))), b: steps.map((r, i) => tidy(g[i] * (1 + along(x, blue, r)))), light: steps.map((r) => tidy(1 / Math.max(0.05, along(x, dark, r)))) }
  } catch { return null }
}

export interface Known { n: string; k: string[]; c: number; m: string[]; a?: number; d?: number[][]; t?: number[][]; v?: number[][] }
interface Base { lenses: Known[]; cameras: Record<string, number> }
let base: Promise<Base> | null = null
export const lensBase = () => (base ??= script('./lenses.js').then(() => (window as unknown as { __lenses: Base }).__lenses).catch((e) => { base = null; throw e }))
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Values between the two nearest calibrated focal lengths. */
function between(list: number[][], f: number): number[] {
  const l = list.filter((x) => x.length), lo = [...l].reverse().find((x) => x[0] <= f) ?? l[0], hi = l.find((x) => x[0] >= f) ?? l[l.length - 1], k = hi[0] === lo[0] ? 0 : (f - lo[0]) / (hi[0] - lo[0])
  return lo.map((v, i) => v + (hi[i] - v) * k)
}
function lightAt(v: number[][], f: number, a: number) {
  const focals = [...new Set(v.map((x) => x[0]))], one = (at: number) => between(v.filter((x) => x[0] === at).map((x) => [Math.log2(x[1]), ...x.slice(2)]), Math.log2(a)).slice(1)
  return between(focals.map((x) => [x, ...one(x)]), f).slice(1)
}
export function profileOf(l: Known, focal: number, aperture: number, crop: number): Profile {
  const f = focal || l.d?.[0]?.[0] || l.v?.[0]?.[0] || 0, size = l.c / crop, short = size * Math.hypot(1, l.a ?? 1.5), d = l.d ? between(l.d, f) : null, t = l.t ? between(l.t, f) : null, v = l.v ? lightAt(l.v, f, aperture || Math.max(...l.v.map((x) => x[1]))) : null
  const bend = (r: number) => { const e = r * short; return d ? d[1] * e ** 3 + d[2] * e * e + d[3] * e + 1 - d[1] - d[2] - d[3] : 1 }
  // Fringing is measured in the bent picture.
  const shift = (r: number, o: number) => { if (!t) return 1; const e = r * short * bend(r); return t[o] + t[o + 1] * e + t[o + 2] * e * e }
  return { g: steps.map((r) => tidy(bend(r))), r: steps.map((r) => tidy(bend(r) * shift(r, 1))), b: steps.map((r) => tidy(bend(r) * shift(r, 4))), light: steps.map((r) => { if (!v) return 1; const e = (r * size) ** 2; return tidy(1 / Math.min(1.2, Math.max(0.12, 1 + v[0] * e + v[1] * e * e + v[2] * e * e * e))) }) }
}
const camera = (b: Base, name: string) => { const k = plain(name); return b.cameras[k] ?? b.cameras[Object.keys(b.cameras).find((x) => k && (x.endsWith(k) || k.endsWith(x))) ?? ''] ?? 0 }
export const cropOf = async (name: string) => camera(await lensBase(), name)
/** The lens named in the photo. Another version of the same lens, or an adapter's name, does not count. */
export async function findLens(s: Taken): Promise<Known | null> {
  if (!s.lens) return null
  const b = await lensBase(), k = plain(s.lens), c = camera(b, s.camera)
  const hits = b.lenses.filter((l) => l.k.some((x) => x === k || (k.length > 8 && x.endsWith(k) && /^(canon|nikon|nikkor|sony|sigma|tamron|tokina|panasonic|olympus|pentax|fujifilm|fujinon|zeiss|samyang|viltrox|leica|lumix)+$/.test(x.slice(0, -k.length)))))
  return hits.sort((x, y) => Math.abs(x.c - c) - Math.abs(y.c - c))[0] ?? null
}
export async function chosen(l: Known, s: Taken, was: Lens, found: boolean): Promise<Lens> { return { ...was, on: true, name: l.n, from: 'list', found, distortion: 100, vignetting: 100, fringing: 100, profile: profileOf(l, s.focal, s.aperture, (await cropOf(s.camera)) || l.c) } }
/** For lenses nobody measured: a plain bend and falloff, and the rings say how much. */
export const byHand = (): Lens => ({ ...noLens(), on: true, name: 'Set by hand', from: 'hand', distortion: 0, vignetting: 0, fringing: 0, profile: { g: steps.map((r) => tidy(1 - 0.09 * r * r)), r: steps.map((r) => tidy((1 - 0.09 * r * r) * (1 + 0.0022 * r * r))), b: steps.map((r) => tidy((1 - 0.09 * r * r) * (1 - 0.0022 * r * r))), light: steps.map((r) => tidy(1 + 1.3 * r ** 3)) } })
