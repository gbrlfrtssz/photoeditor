/* Finds the beats of a track, and makes a few plain tracks of its own. The tracker follows D. Ellis, "Beat Tracking by Dynamic Programming" (2007). */
import type { Grid, Music } from './model'

const RATE = 48000
function fft(re: Float32Array, im: Float32Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, cr = Math.cos(a), ci = Math.sin(a)
    for (let i = 0; i < n; i += len) for (let k = 0, wr = 1, wi = 0; k < len / 2; k++) {
      const p = i + k, q = p + len / 2, xr = re[q] * wr - im[q] * wi, xi = re[q] * wi + im[q] * wr
      re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi
      const t = wr * cr - wi * ci; wi = wr * ci + wi * cr; wr = t
    }
  }
}

/** Beat times in seconds, tempo, and the beat where the strongest part begins. */
export async function findBeats(buffer: AudioBuffer) {
  const step = Math.max(1, Math.round(buffer.sampleRate / 22050)), sr = buffer.sampleRate / step, len = Math.floor(buffer.length / step), x = new Float32Array(len)
  for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < len; i++) { let v = 0; for (let k = 0; k < step; k++) v += d[i * step + k]; x[i] += v / step } }
  const N = 1024, hop = 256, fps = sr / hop, frames = Math.max(0, Math.floor((len - N) / hop)), BANDS = 24, flux = new Float32Array(frames), low = new Float32Array(frames), loud = new Float32Array(frames)
  const edge = Array.from({ length: BANDS + 1 }, (_, i) => Math.round(2 * (N / 4) ** (i / BANDS) + i * 0.6)), win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
  const re = new Float32Array(N), im = new Float32Array(N), last = new Float32Array(BANDS)
  for (let f = 0; f < frames; f++) {
    let e = 0
    for (let i = 0; i < N; i++) { const v = x[f * hop + i]; re[i] = v * win[i]; im[i] = 0; e += v * v }
    loud[f] = Math.sqrt(e / N)
    fft(re, im)
    for (let b = 0; b < BANDS; b++) {
      let s = 0; const a = edge[b], z = Math.max(a + 1, edge[b + 1])
      for (let i = a; i < z; i++) s += Math.hypot(re[i], im[i])
      const v = Math.log(1 + (20 * s) / (z - a)), d = Math.max(0, v - last[b])
      flux[f] += d; if (b < 7) low[f] += d
      last[b] = v
    }
    if (f % 4000 === 3999) await new Promise((r) => setTimeout(r))
  }
  if (frames < fps * 4) return { bpm: 120, beats: [] as number[], best: 0 }
  // Onsets that stand out from the second around them.
  const R = Math.round(fps / 2), sum = new Float32Array(frames + 1), on = new Float32Array(frames)
  for (let i = 0; i < frames; i++) sum[i + 1] = sum[i] + flux[i]
  for (let i = 0; i < frames; i++) { const a = Math.max(0, i - R), b = Math.min(frames, i + R); on[i] = Math.max(0, flux[i] - (sum[b] - sum[a]) / (b - a)) }
  const mean = Math.sqrt(on.reduce((n, v) => n + v * v, 0) / frames) || 1
  for (let i = 0; i < frames; i++) on[i] /= mean
  const auto = (lag: number) => { const i0 = Math.floor(lag), t = lag - i0; let s = 0; for (let i = 0; i + i0 + 1 < frames; i++) s += on[i] * (on[i + i0] * (1 - t) + on[i + i0 + 1] * t); return s / (frames - lag) }
  let bpm = 120, top = -1
  for (let v = 60; v < 190; v += 0.5) { const lag = (60 / v) * fps, w = Math.exp(-0.5 * (Math.log2(v / 118) / 0.9) ** 2), s = w * (auto(lag) + 0.5 * auto(lag * 2) + 0.25 * auto(lag * 4)); if (s > top) { top = s; bpm = v } }
  const T = (60 / bpm) * fps, score = new Float32Array(frames), back = new Int32Array(frames).fill(-1)
  for (let i = 0; i < frames; i++) {
    let m = -Infinity, k = -1
    for (let j = Math.max(0, Math.round(i - 2 * T)); j <= i - T / 2; j++) { const v = score[j] - 100 * Math.log((i - j) / T) ** 2; if (v > m) { m = v; k = j } }
    score[i] = on[i] + (m > 0 ? m : 0); back[i] = m > 0 ? k : -1
  }
  let end = frames - 1
  for (let i = Math.max(0, frames - Math.round(T * 1.5)); i < frames; i++) if (score[i] > score[end]) end = i
  const path: number[] = []
  for (let i = end; i >= 0; i = back[i]) path.unshift(i)
  const beats = path.map((f) => (f * hop + N / 2) / sr)
  // Which beat of four is the strong one, and the 16 beats that lift most over what came before.
  const hit = (a: Float32Array, f: number) => Math.max(...a.subarray(Math.max(0, f - 2), f + 3)), phase = [0, 1, 2, 3].map((p) => path.reduce((n, f, i) => n + (i % 4 === p ? hit(low, f) : 0), 0) / Math.ceil((path.length - p) / 4)), bar = phase.indexOf(Math.max(...phase))
  const level = path.map((f, i) => { let s = 0; const z = path[i + 1] ?? frames; for (let k = f; k < z; k++) s += loud[k]; return s / Math.max(1, z - f) }), avg = (a: number, b: number) => { const v = level.slice(Math.max(0, a), b); return v.length ? v.reduce((n, q) => n + q, 0) / v.length : 0 }
  let best = bar, gain = -1
  for (let i = bar; i + 32 < beats.length; i += 4) { const g = avg(i, i + 16) + 0.6 * Math.max(0, avg(i, i + 8) - avg(i - 8, i)); if (g > gain * 1.02) { gain = g; best = i } }
  return { bpm: beats.length > 2 ? (60 * (beats.length - 1)) / (beats[beats.length - 1] - beats[0]) : bpm, beats, best }
}
export function peaksOf(b: AudioBuffer, n = 1600) {
  const d = b.getChannelData(0), k = d.length / n, o: number[] = []
  for (let i = 0; i < n; i++) { let m = 0; for (let j = Math.floor(i * k), e = Math.floor((i + 1) * k), s = Math.max(1, Math.floor(k / 200)); j < e; j += s) m = Math.max(m, Math.abs(d[j])); o.push(m) }
  const top = Math.max(...o) || 1
  return o.map((v) => v / top)
}
export async function readMusic(file: File): Promise<Music> {
  let buffer: AudioBuffer
  try { buffer = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await file.arrayBuffer()) } catch { throw new Error('This audio file could not be opened. Try an MP3, M4A or WAV.') }
  if (buffer.duration > 900) throw new Error('This track is longer than 15 minutes. Use a shorter one.')
  const b = await findBeats(buffer)
  return { name: file.name.replace(/\.\w+$/, ''), buffer, ...b, peaks: peaksOf(buffer), built: false }
}

/** Halves or doubles the beat count when the tracker locked on to the wrong level. */
export const respace = (m: Music, how: 'half' | 'double'): Music => ({ ...m, bpm: how === 'half' ? m.bpm / 2 : m.bpm * 2, best: how === 'half' ? Math.round(m.best / 2) : m.best * 2,
  beats: how === 'half' ? m.beats.filter((_, i) => i % 2 === m.best % 2) : m.beats.flatMap((b, i) => (i + 1 < m.beats.length ? [b, (b + m.beats[i + 1]) / 2] : [b])) })

// ---------- plain tracks made here ----------

interface Kit { name: string; about: string; bpm: number; chords: number[][]; kick: number[]; snare: number[]; hat: number[]; swing: number; bass: number[]; pad: OscillatorType; tone: number; pluck: boolean }
export const KITS: Kit[] = [
  { name: 'Night drive', about: 'steady and electronic', bpm: 118, chords: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 67]], kick: [0, 1, 2, 3], snare: [1, 3], hat: [0.5, 1.5, 2.5, 3.5], swing: 0, bass: [0.5, 1.5, 2.5, 3.5], pad: 'sawtooth', tone: 1100, pluck: true },
  { name: 'Slow walk', about: 'soft and laid-back', bpm: 82, chords: [[50, 57, 60, 65], [55, 59, 62, 65], [48, 55, 59, 64], [57, 60, 64, 67]], kick: [0, 1.75, 2.5], snare: [1, 3], hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], swing: 0.08, bass: [0, 1.75, 2.5], pad: 'triangle', tone: 1500, pluck: false },
  { name: 'Quick frames', about: 'fast, for many photos', bpm: 140, chords: [[52, 59, 64, 67], [48, 55, 60, 64], [55, 59, 62, 67], [50, 57, 62, 66]], kick: [0, 1.5, 2.5], snare: [2], hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.25, 3.5, 3.75], swing: 0, bass: [0, 1.5, 2.5], pad: 'sawtooth', tone: 1500, pluck: true }]
export async function makeTrack(k: Kit): Promise<Music> {
  const beat = 60 / k.bpm, BARS = 32, dur = BARS * 4 * beat, c = new OfflineAudioContext(2, Math.ceil((dur + 0.1) * RATE), RATE), hz = (n: number) => 440 * 2 ** ((n - 69) / 12)
  const out = c.createDynamicsCompressor(), master = c.createGain(); out.threshold.value = -14; out.ratio.value = 4; master.gain.value = 0.8; out.connect(master).connect(c.destination)
  const noise = c.createBuffer(1, RATE, RATE), nd = noise.getChannelData(0); let seed = 7
  for (let i = 0; i < RATE; i++) { seed = (seed * 16807) % 2147483647; nd[i] = (seed / 2147483647) * 2 - 1 }
  const duck = c.createGain(), soft = c.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = k.tone; soft.Q.value = 0.6; soft.connect(duck).connect(out)
  const env = (g: AudioParam, t: number, v: number, d: number, a = 0.003) => { g.setValueAtTime(0.0001, t); g.exponentialRampToValueAtTime(v, t + a); g.exponentialRampToValueAtTime(0.0001, t + d) }
  const burst = (t: number, type: BiquadFilterType, f: number, v: number, d: number) => { const s = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; q.type = type; q.frequency.value = f; env(g.gain, t, v, d); s.connect(q).connect(g).connect(out); s.start(t, (t * 0.37) % 0.5, d + 0.05) }
  const note = (type: OscillatorType, f: number, t: number, d: number, v: number, to: AudioNode, a = 0.01, bend = 0) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; o.detune.value = bend; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + Math.max(a, d - 0.06)); g.gain.linearRampToValueAtTime(0, t + d); o.connect(g).connect(to); o.start(t); o.stop(t + d + 0.02) }
  for (let bar = 0; bar < BARS; bar++) {
    const t0 = bar * 4 * beat, chord = k.chords[bar % 4], at = (b: number) => t0 + (b + (b % 1 === 0.5 ? k.swing : 0)) * beat, full = bar % 16 >= 4, open = bar % 16 >= 2
    for (const b of k.kick) { const t = at(b), o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.09); env(g.gain, t, 0.95, 0.3); o.connect(g).connect(out); o.start(t); o.stop(t + 0.32); duck.gain.setValueAtTime(0.35, t); duck.gain.linearRampToValueAtTime(1, t + beat * 0.45) }
    if (open) for (const b of k.snare) { burst(at(b), 'bandpass', 1900, 0.55, 0.17); burst(at(b), 'highpass', 5000, 0.16, 0.1) }
    if (full) for (const b of k.hat) burst(at(b), 'highpass', 8500, b % 1 ? 0.16 : 0.09, 0.05)
    if (bar % 8 === 0) burst(t0, 'highpass', 4500, 0.2, 1.1)
    for (const n of chord) for (const d of [-7, 7]) note(k.pad, hz(n), t0, 4 * beat, 0.055, soft, 0.06, d)
    if (open) for (const b of k.bass) note('triangle', hz(chord[0] - 12 - (chord[0] > 54 ? 12 : 0)), at(b), beat * 0.45, 0.34, out)
    if (k.pluck && full) for (let i = 0; i < 8; i++) { const g = c.createGain(); g.gain.value = 1; g.connect(out); note('triangle', hz(chord[[0, 2, 1, 3, 2, 1, 3, 2][i]] + 12), at(i / 2), beat * 0.22, 0.09, g, 0.005) }
  }
  const all = await c.startRendering(), len = Math.round(dur * RATE), buffer = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: RATE })
  for (let i = 0; i < 2; i++) buffer.copyToChannel(all.getChannelData(i).subarray(0, len), i)
  return { name: k.name, buffer, bpm: k.bpm, beats: Array.from({ length: BARS * 4 + 1 }, (_, i) => i * beat), best: 16, peaks: peaksOf(buffer), built: true }
}

/** Sends the track to `c`, from second `t` of a reel that lasts `dur` seconds, with a short fade at the end. */
export function playInto(c: BaseAudioContext, m: Music, g: Grid, volume: number, dur: number, t: number, when: number, to: AudioNode = c.destination) {
  const s = c.createBufferSource(), v = c.createGain(), fade = Math.min(0.9, dur / 4), end = when + dur - t
  s.buffer = m.buffer
  if (g.loop && g.loop < dur) { s.loop = true; s.loopStart = g.from; s.loopEnd = g.from + g.loop }
  v.gain.setValueAtTime(volume / 100, when)
  v.gain.setValueAtTime(volume / 100, Math.max(when, end - fade)); v.gain.linearRampToValueAtTime(0, Math.max(when + 0.01, end))
  s.connect(v).connect(to)
  s.start(when, g.from + (g.loop ? t % g.loop : t)); s.stop(Math.max(when + 0.01, end))
  return { stop: () => { try { s.stop() } catch { /* already ended */ } s.disconnect() }, gain: v }
}
