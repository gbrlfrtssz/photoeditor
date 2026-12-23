/* What a reel is made of. Lengths are in beats, so every cut lands on the music. */
export type Motion = 'still' | 'in' | 'out' | 'left' | 'right' | 'up' | 'down'
export type Enter = 'cut' | 'flash' | 'zoom' | 'whip' | 'shutter' | 'fade'
export type Fit = 'fill' | 'blur' | 'print'
export type Style = 'clean' | 'serif' | 'bold' | 'box'
export type Anim = 'beat' | 'rise' | 'type' | 'fade' | 'none'
export type Fx = 'whoosh' | 'hit' | 'shutter' | 'riser' | 'tick'
/** One spoken word, in seconds of its clip. */
export interface Said { w: string; a: number; z: number }
export type CapLook = 'plain' | 'box' | 'mark'
export interface Caps { on: boolean; look: CapLook; many: number; place: number; size: number }
export type Place = 'top' | 'middle' | 'bottom'
/** x and y say which part of the picture to keep in frame, 0..1. `from` is where a clip starts, in seconds. */
export interface Shot { id: string; media: string; beats: number; motion: Motion; enter: Enter; fit: Fit; x: number; y: number; zoom: number; from: number
  /** How loud the clip's own sound is, 0..100. Left out: on when its speech is captioned. */
  sound?: number
  /** The effect when the shot comes in. Left out: whatever suits the transition. */
  fx?: Fx | 'none' }
export interface Words { id: string; text: string; at: number; beats: number; style: Style; anim: Anim; place: Place; size: number }
export interface Reel { shots: Shot[]; words: Words[]; pulse: boolean; look: string; bpm: number; start: number; volume: number
  /** Sound effects, 0..100. */
  fx: number
  caps: Caps; said: Record<string, Said[]> }
export interface Media { id: string; kind: 'photo' | 'clip'; name: string; width: number; height: number; duration: number; file: Blob; looked: Blob | null; bitmap: ImageBitmap | null; video: HTMLVideoElement | null; thumb: string; facts: string; film: string | null; graded: boolean; ai: boolean
  /** For a photo that was made to move: the photo and how its shot was, to go back to. */
  still?: { media: string; motion: Motion; x: number; y: number; zoom: number } }
export interface Music { name: string; buffer: AudioBuffer; bpm: number; beats: number[]; best: number; peaks: number[]; built: boolean }

export const MOTIONS: [Motion, string][] = [['still', 'Still'], ['in', 'Push in'], ['out', 'Pull out'], ['left', 'Pan left'], ['right', 'Pan right'], ['up', 'Move up'], ['down', 'Move down']]
export const ENTERS: [Enter, string][] = [['cut', 'Cut'], ['flash', 'Flash'], ['zoom', 'Zoom punch'], ['whip', 'Whip pan'], ['shutter', 'Shutter'], ['fade', 'Dissolve']]
export const FITS: [Fit, string][] = [['fill', 'Fill the frame'], ['blur', 'Whole photo, blurred sides'], ['print', 'Whole photo, as a print']]
export const STYLES: [Style, string][] = [['clean', 'Clean'], ['serif', 'Serif'], ['bold', 'Bold'], ['box', 'Label']]
export const ANIMS: [Anim, string][] = [['beat', 'Word by word, on the beat'], ['rise', 'Rise'], ['type', 'Typed'], ['fade', 'Fade'], ['none', 'Just there']]
export const PLACES: [Place, string][] = [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']]
export const FXS: [Fx | 'none' | 'auto', string][] = [['auto', 'Suits the cut'], ['none', 'None'], ['whoosh', 'Whoosh'], ['hit', 'Hit'], ['shutter', 'Camera shutter'], ['riser', 'Riser into it'], ['tick', 'Tick']]
export const LIMIT = 40

export const empty = (): Reel => ({ shots: [], words: [], pulse: true, look: '', bpm: 120, start: 0, volume: 90, fx: 0, caps: { on: true, look: 'plain', many: 3, place: 72, size: 100 }, said: {} })
export const newShot = (m: Media, o: Partial<Shot> = {}): Shot => ({ id: crypto.randomUUID(), media: m.id, beats: m.kind === 'clip' ? 6 : 2, motion: m.kind === 'clip' ? 'still' : 'in', enter: 'cut', fit: 'fill', x: 0.5, y: 0.5, zoom: 1, from: 0, ...o })
export const newWords = (o: Partial<Words> = {}): Words => ({ id: crypto.randomUUID(), text: 'Your text', at: 0, beats: 4, style: 'serif', anim: 'beat', place: 'middle', size: 100, ...o })
export const total = (r: Reel) => r.shots.reduce((n, s) => n + s.beats, 0)
/** First beat of every shot, and the end of the last one. */
export const starts = (r: Reel) => { const o = [0]; for (const s of r.shots) o.push(o[o.length - 1] + s.beats); return o }

/** Turns beats into seconds. Music rarely keeps a perfect tempo, so its own measured beats are used. After its last beat it starts again. */
export interface Grid { time: (beat: number) => number; beat: (time: number) => number; from: number; loop: number }
export function grid(reel: Reel, music: Music | null): Grid {
  if (!music || music.beats.length < 8) { const s = 60 / reel.bpm; return { time: (b) => b * s, beat: (t) => t / s, from: 0, loop: 0 } }
  const first = Math.min(reel.start, music.beats.length - 5), b = music.beats, from = b[first], n = Math.floor((b.length - 1 - first) / 4) * 4, loop = b[first + n] - from
  const time = (x: number) => { const k = Math.floor(x / n), r = x - k * n, i = Math.floor(r), f = r - i, a = b[first + i], z = b[Math.min(first + i + 1, b.length - 1)]; return k * loop + a + (z - a) * f - from }
  const beat = (t: number) => { const k = Math.floor(t / loop), r = t - k * loop + from; let lo = first, hi = first + n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m] <= r) lo = m; else hi = m } return k * n + lo - first + Math.min(1, (r - b[lo]) / (b[lo + 1] - b[lo])) }
  return { time, beat, from, loop }
}

/** A montage without AI: the order you added things in, quick cuts in a pattern that breathes every eight beats. */
export function quickCut(media: Media[], seconds: number, bpm: number): Shot[] {
  const goal = Math.max(4, Math.round((seconds * bpm) / 60 / 4) * 4), pattern = [4, 2, 2, 1, 1, 2, 4, 2, 1, 1, 2, 2], move: Motion[] = ['in', 'left', 'out', 'right', 'in', 'up'], out: Shot[] = []
  if (!media.length) return out
  for (let i = 0, left = goal; left > 0; i++) {
    const m = media[i % media.length], again = Math.floor(i / media.length)
    const b = Math.min(left, Math.max(m.kind === 'clip' ? 4 : 1, pattern[i % pattern.length]))
    out.push(newShot(m, { beats: b, motion: m.kind === 'clip' ? 'still' : move[i % move.length], enter: i && i % 7 === 0 ? 'flash' : i && i % 5 === 0 ? 'zoom' : 'cut', zoom: m.kind === 'photo' && again % 2 ? 1.5 : 1, from: m.kind === 'clip' ? Math.min(again * 2, Math.max(0, m.duration - 3)) : 0 }))
    left -= b
  }
  return out
}
/** Stretches or trims the shots to a number of beats, keeping their proportions. */
export function toLength(shots: Shot[], goal: number): Shot[] {
  const sum = shots.reduce((n, s) => n + s.beats, 0)
  if (!sum) return shots
  const list = shots.slice(0, goal), k = goal / list.reduce((n, s) => n + s.beats, 0), b = list.map((s) => Math.max(1, Math.round(s.beats * k)))
  let off = goal - b.reduce((n, v) => n + v, 0)
  while (off) { const i = off > 0 ? b.indexOf(Math.min(...b)) : b.indexOf(Math.max(...b)); b[i] += Math.sign(off); off -= Math.sign(off) }
  return list.map((s, i) => ({ ...s, beats: b[i] }))
}
