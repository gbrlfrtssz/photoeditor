import type { Mask, MaskType, MaskKey, BandName, Channel, Config, Glow, GlowMode, GlowSet, NumericKey, Point, Wheel, Zone } from './types'

export const BANDS: [BandName, string][] = [['red', '#e5484d'], ['orange', '#ef8e3b'], ['yellow', '#e6cf3f'], ['green', '#4fae57'], ['aqua', '#3fb9b9'], ['blue', '#4a7fe0'], ['purple', '#8a5bd6'], ['magenta', '#d357b0']]
export const ZONES: Zone[] = ['shadows', 'midtones', 'highlights']
export const CHANNELS: [Channel, string, string][] = [['rgb', 'RGB', '#ececec'], ['red', 'Red', '#ff7a72'], ['green', 'Green', '#6fcf7c'], ['blue', 'Blue', '#7eaaff']]
const flat = (): Wheel => ({ hue: 0, saturation: 0, luminance: 0 })
const line = (): Point[] => [[0, 0], [1, 1]]

/** Subtle to start with; the sliders go much further. */
export const glowSet = (m: GlowMode): GlowSet => ({
  diffusion: { amount: 40, spread: 50, range: 60, warmth: 0, threshold: 30, radius: 45, opacity: 100, saturation: 100, protect: 70 },
  bloom: { amount: 28, spread: 40, range: 45, warmth: 0, threshold: 62, radius: 38, opacity: 100, saturation: 110, protect: 70 },
  halation: { amount: 34, spread: 35, range: 35, warmth: 0, threshold: 72, radius: 28, opacity: 100, saturation: 100, protect: 70 },
}[m])
export const glowOff = (): Glow => ({ on: false, mode: 'diffusion', where: 'all', spill: false, diffusion: glowSet('diffusion'), bloom: glowSet('bloom'), halation: glowSet('halation') })
export const GLOWS: [GlowMode, string, string][] = [['diffusion', 'Diffusion', 'Softens bright areas and spreads their light, like a Black Mist filter.'], ['bloom', 'Bloom', 'Light spills from lamps, reflections and other bright spots.'], ['halation', 'Halation', 'A thin red-orange halo around bright edges, as on film.']]

export const neutral = (): Config => ({
  version: 1, exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, temperature: 0, tint: 0, saturation: 0, vibrance: 0,
  clarity: 0, texture: 0, dehaze: 0, sharpness: 0, noise_reduction: 0, vignette: 0, grain: 0, grain_size: 25,
  hsl: Object.fromEntries(BANDS.map(([n]) => [n, flat()])) as Config['hsl'],
  grading: { shadows: flat(), midtones: flat(), highlights: flat(), balance: 0 },
  curves: { rgb: line(), red: line(), green: line(), blue: line() },
  masks: [], film: 'none', film_amount: 100, glow: glowOff(), harmony: null,
})
const text = (c: Config) => JSON.stringify({ ...neutral(), ...c })
export const same = (a: Config, b: Config) => text(a) === text(b)

export interface Control { key: NumericKey; label: string; min: number; max: number; step?: number; track?: string }
const s = (key: NumericKey, label: string, track?: string): Control => ({ key, label, min: -100, max: 100, track })
const p = (key: NumericKey, label: string): Control => ({ key, label, min: 0, max: 100 })
export const LIGHT: Control[] = [{ key: 'exposure', label: 'Exposure', min: -5, max: 5, step: 0.05 }, s('contrast', 'Contrast'), s('highlights', 'Highlights'), s('shadows', 'Shadows'), s('whites', 'Whites'), s('blacks', 'Blacks')]
export const COLOUR: Control[] = [s('temperature', 'Temperature', 'linear-gradient(90deg,#4a7fe0,#8a8a8a,#e6b43f)'), s('tint', 'Tint', 'linear-gradient(90deg,#4fae57,#8a8a8a,#d357b0)'), s('saturation', 'Saturation'), s('vibrance', 'Vibrance')]
export const DETAIL: Control[] = [s('clarity', 'Clarity'), s('texture', 'Texture'), s('dehaze', 'Dehaze'), p('sharpness', 'Sharpness'), p('noise_reduction', 'Noise reduction')]
export const EFFECTS: Control[] = [s('vignette', 'Vignette'), p('grain', 'Grain'), p('grain_size', 'Grain size')]

const g = (key: keyof GlowSet, label: string, max = 100) => ({ key, label, min: 0, max })
export const GLOW_MAIN = [g('amount', 'Amount'), g('spread', 'Spread'), g('range', 'Range'), { ...g('warmth', 'Warmth'), min: -100 }]
export const GLOW_MORE = [g('threshold', 'Threshold'), g('radius', 'Radius'), g('opacity', 'Opacity'), g('saturation', 'Saturation', 200), g('protect', 'Highlight protection')]
/** Warmth goes from cool to warm, and for the halo of film from amber to red. */
export const glowTrack = (m: GlowMode) => (m === 'halation' ? 'linear-gradient(90deg,#e6a43f,#e8642c,#d5302a)' : COLOUR[0].track!)

/** Same monotone cubic as the engine, so the drawn line is the applied curve. */
export function spline(pts: Point[]) {
  const d = pts.slice(1).map((q, i) => (q[1] - pts[i][1]) / (q[0] - pts[i][0]))
  const m = pts.map((_, i) => (i === 0 ? d[0] : i === pts.length - 1 ? d[i - 1] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2))
  d.forEach((di, i) => {
    if (di === 0) { m[i] = m[i + 1] = 0; return }
    const a = m[i] / di, b = m[i + 1] / di, q = a * a + b * b
    if (q > 9) { const t = 3 / Math.sqrt(q); m[i] = t * a * di; m[i + 1] = t * b * di }
  })
  return (x: number) => {
    if (x <= pts[0][0]) return pts[0][1]
    if (x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1]
    let i = 0
    while (x > pts[i + 1][0]) i++
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t
    return Math.min(1, Math.max(0, (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1]))
  }
}

/** How many reference photos fit at a time. */
export const MAX_REFS = 12
export const MASK_TYPES: [MaskType, string, string][] = [
  ['object', 'Object', 'Click a thing in the photo and only that thing is selected.'], ['brush', 'Brush', 'Paint over the area you want to change.'],
  ['shape', 'Lasso', 'Draw around the area by hand, then move its points.'], ['linear', 'Linear gradient', 'Drag on the photo. Good for skies and foregrounds.'],
  ['radial', 'Radial gradient', 'Drag on the photo to place an oval around a subject.'], ['brightness', 'Brightness range', 'Selects by how light or dark the photo is.'], ['colour', 'Colour range', 'Click a colour on the photo to select it.']]
export const newMask = (type: MaskType, n: number): Mask => ({
  id: crypto.randomUUID(), name: `${MASK_TYPES.find((t) => t[0] === type)![1]} ${n}`, type, on: true, invert: false, adjust: {}, a: type === 'radial' ? [0.5, 0.5] : [0.5, 0], b: type === 'radial' ? [0.22, 0.28] : [0.5, 0.5],
  feather: type === 'object' || type === 'shape' ? 4 : 50, grow: 0, amount: 100, cover: true, angle: 0, range: type === 'brightness' ? [60, 100] : [0, 100], hue: 0, width: 30, picked: false, strokes: [] })
const m = (key: MaskKey, label: string, track?: string) => ({ key, label, min: key === 'exposure' ? -4 : -100, max: key === 'exposure' ? 4 : 100, step: key === 'exposure' ? 0.05 : 1, track })
export const MASK_CONTROLS = [m('exposure', 'Exposure'), m('contrast', 'Contrast'), m('highlights', 'Highlights'), m('shadows', 'Shadows'), m('temperature', 'Temperature', COLOUR[0].track), m('tint', 'Tint', COLOUR[1].track), m('saturation', 'Saturation'), m('clarity', 'Clarity'), m('dehaze', 'Dehaze'), m('glow', 'Glow')]
/** A mask that asks for glow while it is off turns it on, inside masks only. */
export const glowFromMask = (c: Config, masks: Mask[]): Config => {
  const more = !c.glow.on && masks.some((x) => (x.adjust.glow ?? 0) > 0 && (c.masks.find((y) => y.id === x.id)?.adjust.glow ?? 0) !== x.adjust.glow)
  return { ...c, masks, glow: more ? { ...c.glow, on: true, where: 'masks' } : c.glow }
}
