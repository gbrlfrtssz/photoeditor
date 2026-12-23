/* Everything that is heard: the music, which steps back while someone speaks, the sound of the clips, and effects on the cuts. Preview and export both use this. */
import { soundOf } from './captions'
import { starts, total, type Fx, type Grid, type Media, type Music, type Reel, type Shot } from './model'
import { playInto } from './music'

const RATE = 48000, made = new Map<Fx, AudioBuffer>()
/** Where in the effect its strongest moment lies: that is what lands on the cut. */
const PEAK: Record<Fx, number> = { whoosh: 0.2, hit: 0.01, shutter: 0.01, riser: 1.1, tick: 0.004 }, LEVEL: Record<Fx, number> = { whoosh: 0.5, hit: 0.75, shutter: 0.5, riser: 0.35, tick: 0.35 }
async function build(k: Fx): Promise<AudioBuffer> {
  const len = { whoosh: 0.55, hit: 0.9, shutter: 0.3, riser: 1.3, tick: 0.08 }[k], c = new OfflineAudioContext(1, Math.ceil(len * RATE), RATE), noise = c.createBuffer(1, RATE * 2, RATE), d = noise.getChannelData(0)
  let seed = 11; for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 2147483647) * 2 - 1 }
  const air = (type: BiquadFilterType, q: number, f: [number, number][], v: [number, number][]) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f[0][1], 0); f.slice(1).forEach(([t, x]) => b.frequency.exponentialRampToValueAtTime(x, t)); g.gain.setValueAtTime(v[0][1], 0); v.slice(1).forEach(([t, x]) => g.gain.linearRampToValueAtTime(x, t)); s.connect(b).connect(g).connect(c.destination); s.start() }
  const tone = (f: [number, number], t: number, dur: number, v: number) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f[0], t); o.frequency.exponentialRampToValueAtTime(f[1], t + dur * 0.4); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(c.destination); o.start(t) }
  if (k === 'whoosh') air('bandpass', 0.9, [[0, 260], [0.2, 2600], [0.52, 420]], [[0, 0], [0.2, 1.5], [0.52, 0]])
  if (k === 'hit') { tone([150, 38], 0, 0.85, 0.95); air('lowpass', 0.4, [[0, 3000], [0.2, 200]], [[0, 0.7], [0.12, 0.1], [0.3, 0]]) }
  if (k === 'shutter') { air('highpass', 0.5, [[0, 2600], [0.3, 2600]], [[0, 1], [0.018, 0], [0.085, 0], [0.09, 0.8], [0.12, 0]]); tone([420, 180], 0, 0.05, 0.4); tone([360, 150], 0.088, 0.05, 0.3) }
  if (k === 'riser') air('bandpass', 2.2, [[0, 300], [1.1, 5200], [1.3, 5200]], [[0, 0], [1.1, 1.6], [1.16, 0]])
  if (k === 'tick') tone([2400, 1500], 0, 0.06, 0.8)
  return c.startRendering()
}
const suits = (s: Shot): Fx | null => ({ whip: 'whoosh', zoom: 'hit', flash: 'shutter', shutter: 'shutter', fade: null, cut: null } as const)[s.enter]
export const fxOf = (s: Shot, i: number): Fx | null => (s.fx === 'none' ? null : s.fx ?? (i ? suits(s) : null))

const heard = new WeakMap<Blob, Promise<AudioBuffer | null>>()
const soundtrack = (m: Media) => { let p = heard.get(m.file); if (!p) { p = m.file.arrayBuffer().then((b) => new OfflineAudioContext(2, 1, RATE).decodeAudioData(b)).catch(() => null); heard.set(m.file, p) } return p }
export type Loaded = Map<string, AudioBuffer>
/** Opens the sound of the clips that are heard, and makes the effects that are used. */
export async function loadSound(reel: Reel, media: Media[]): Promise<Loaded> {
  const out: Loaded = new Map()
  for (const s of reel.shots) { const m = media.find((x) => x.id === s.media); if (m?.kind === 'clip' && soundOf(reel, s) > 0 && !out.has(m.id)) { const b = await soundtrack(m); if (b) out.set(m.id, b) } }
  if (reel.fx) for (const k of new Set(reel.shots.map(fxOf))) if (k && !made.has(k)) made.set(k, await build(k))
  return out
}
export const isHeard = (reel: Reel, media: Media[]) => (reel.fx > 0 && reel.shots.some((s, i) => fxOf(s, i))) || reel.shots.some((s) => soundOf(reel, s) > 0 && media.find((m) => m.id === s.media)?.kind === 'clip')

/** The parts of the reel where someone speaks, in seconds. */
function speech(reel: Reel, g: Grid, clips: Loaded): [number, number][] {
  const at = starts(reel), out: [number, number][] = []
  reel.shots.forEach((s, i) => {
    if (!clips.has(s.media) || !soundOf(reel, s)) return
    const a = g.time(at[i]), z = g.time(at[i + 1]), said = reel.said[s.media]
    for (const [p, q] of said?.length ? said.map((w) => [a + w.a - s.from, a + w.z - s.from]) : [[a, z]]) { const x = Math.max(a, p) - 0.2, y = Math.min(z, q) + 0.3, l = out[out.length - 1]; if (y <= a || x >= z) continue; if (l && x - l[1] < 0.6) l[1] = Math.max(l[1], y); else out.push([x, y]) }
  })
  return out
}
/** Plays the reel into `c` from second `t`, starting at `when`. */
export function play(c: BaseAudioContext, reel: Reel, music: Music | null, g: Grid, clips: Loaded, dur: number, t: number, when: number) {
  const bus = c.createGain(), on: { stop: () => void }[] = [], at = starts(reel), LOW = 0.22
  bus.connect(c.destination)
  if (music && reel.volume) {
    const duck = c.createGain(), quiet = speech(reel, g, clips), now = quiet.some(([a, z]) => t >= a && t < z)
    duck.gain.setValueAtTime(now ? LOW : 1, when)
    for (const [a, z] of quiet) { if (a > t) { duck.gain.setValueAtTime(1, when + a - t); duck.gain.linearRampToValueAtTime(LOW, when + a - t + 0.18) } if (z > t) { const e = Math.max(when + 0.01, when + z - t); duck.gain.setValueAtTime(LOW, e); duck.gain.linearRampToValueAtTime(1, e + 0.35) } }
    duck.connect(bus); on.push(playInto(c, music, g, reel.volume, dur, t, when, duck))
  }
  const one = (b: AudioBuffer, start: number, offset: number, len: number, v: number, soft: number) => {
    const late = Math.max(0, t - start), left = Math.min(len, b.duration - offset) - late
    if (left <= 0.005) return
    const s = c.createBufferSource(), n = c.createGain(), a = when + Math.max(0, start - t)
    s.buffer = b; n.gain.setValueAtTime(0, a); n.gain.linearRampToValueAtTime(v, a + soft); n.gain.setValueAtTime(v, Math.max(a + soft, a + left - soft)); n.gain.linearRampToValueAtTime(0, a + left)
    s.connect(n).connect(bus); s.start(a, offset + late, left); on.push({ stop: () => { try { s.stop() } catch { /* over */ } } })
  }
  reel.shots.forEach((s, i) => {
    const a = g.time(at[i]), z = g.time(at[i + 1]), b = clips.get(s.media), v = soundOf(reel, s), k = reel.fx ? fxOf(s, i) : null, e = k && made.get(k)
    if (b && v) one(b, a, s.from, z - a, v / 100, 0.012)
    if (k && e) { const lead = Math.min(PEAK[k], a); one(e, a - lead, PEAK[k] - lead, Math.min(e.duration, dur - a + lead), (LEVEL[k] * reel.fx) / 100, 0.002) }
  })
  return { stop: () => { on.forEach((x) => x.stop()); bus.disconnect() } }
}

/** Cuts the silent parts out of the shots where someone speaks. What follows stays on the beat. */
export function tighten(reel: Reel, g: Grid, gap = 0.3): Reel {
  const at = starts(reel), shots: Shot[] = [], moved: [number, number][] = []
  let b = 0
  reel.shots.forEach((s, i) => {
    const from = b, secs = g.time(at[i + 1]) - g.time(at[i]), said = (reel.said[s.media] ?? []).filter((w) => w.z > s.from + 0.05 && w.a < s.from + secs - 0.05)
    if (!said.length) { shots.push(s); b += s.beats } else {
      const parts: [number, number][] = []
      for (const w of said) { const l = parts[parts.length - 1]; if (l && w.a - l[1] <= gap) l[1] = Math.max(l[1], w.z); else parts.push([w.a, w.z]) }
      parts.forEach((p, k) => { p[0] = Math.max(s.from, p[0] - 0.07, k ? parts[k - 1][1] + 0.02 : 0); p[1] = Math.min(s.from + secs, p[1] + 0.12) })
      if (parts.reduce((n, p) => n + p[1] - p[0], 0) > secs - 0.15) { shots.push(s); b += s.beats } else parts.forEach((p, k) => {
        let z = g.beat(g.time(b) + p[1] - p[0])
        if (k === parts.length - 1) z = Math.max(b + 0.5, Math.ceil(z - 0.05))
        shots.push({ ...s, id: k ? crypto.randomUUID() : s.id, enter: k ? 'cut' : s.enter, fx: k ? 'none' : s.fx, from: p[0], beats: z - b, zoom: k % 2 ? Math.min(2.5, s.zoom * 1.08) : s.zoom }); b = z
      })
    }
    moved.push([at[i], from])
  })
  const shift = (x: number) => { let k = 0; while (k < moved.length - 1 && moved[k + 1][0] <= x) k++; const end = moved[k + 1]?.[1] ?? b; return Math.min(moved[k][1] + x - moved[k][0], Math.max(moved[k][1], end - 1)) }
  const sum = total({ ...reel, shots })
  return { ...reel, shots, words: reel.words.map((w) => { const a = Math.round(shift(w.at)); return { ...w, at: a, beats: Math.max(1, Math.min(w.beats, Math.floor(sum) - a)) } }).filter((w) => w.at < sum - 0.9) }
}
