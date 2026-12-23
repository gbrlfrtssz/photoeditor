// Listens to speech and says which word was spoken when. OpenAI Whisper base (MIT) in 8 bits; the steps around the network follow openai/whisper (MIT).
import * as ort from 'onnxruntime-web/wasm'
const RATE = 16000, SOT = 50258, EOT = 50257, LANG = 50259, TASK = 50359, NOTIME = 50363, NOSPEECH = 50362
const LANGS = 'en zh de es ru ko fr ja pt tr pl ca nl ar sv it id hi fi vi he uk el ms cs ro da hu ta no th ur hr bg lt la mi ml cy sk te fa lv bn sr az sl kn et mk br eu is hy ne mn bs kk sq sw gl mr pa si km sn yo so af oc ka be tg sd gu am yi lo uz fo ht ps tk nn mt sa lb my bo tl mg as tt haw ln ha ba jw su'.split(' ')
const QUIET = [1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93]
let enc, dec, table
const tell = (m, t = []) => self.postMessage(m, t)

// ---------- sound to picture ----------
const N = 400, HOP = 160, BINS = 201, MELS = 80
const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)), cos = Float32Array.from({ length: N }, (_, i) => Math.cos((2 * Math.PI * i) / N)), sin = Float32Array.from({ length: N }, (_, i) => Math.sin((2 * Math.PI * i) / N))
const toMel = (f) => (f < 1000 ? (3 * f) / 200 : 15 + Math.log(f / 1000) / (Math.log(6.4) / 27)), toHz = (m) => (m < 15 ? (200 * m) / 3 : 1000 * Math.exp((Math.log(6.4) / 27) * (m - 15)))
const bank = (() => { const p = Array.from({ length: MELS + 2 }, (_, i) => toHz((toMel(8000) * i) / (MELS + 1))); return Array.from({ length: MELS }, (_, m) => { const w = [], [a, b, c] = [p[m], p[m + 1], p[m + 2]]; for (let k = 0; k < BINS; k++) { const f = (k * RATE) / N, v = Math.max(0, Math.min((f - a) / (b - a), (c - f) / (c - b))); if (v > 0) w.push([k, (v * 2) / (c - a)]) } return w }) })()
function picture(x) {
  const T = Math.floor(x.length / HOP), out = new Float32Array(MELS * T), at = (i) => x[i < 0 ? -i : i >= x.length ? 2 * x.length - 2 - i : i] ?? 0, f = new Float32Array(N), pow = new Float32Array(BINS)
  let top = -Infinity
  for (let t = 0; t < T; t++) {
    for (let i = 0; i < N; i++) f[i] = at(t * HOP + i - N / 2) * win[i]
    // The signal is real, so its mirrored halves are folded before the sum.
    for (let k = 0; k < BINS; k++) { let re = f[0] + (k % 2 ? -f[N / 2] : f[N / 2]), im = 0; for (let i = 1, q = k; i < N / 2; i++, q = (q + k) % N) { re += (f[i] + f[N - i]) * cos[q]; im += (f[i] - f[N - i]) * sin[q] } pow[k] = re * re + im * im }
    for (let m = 0; m < MELS; m++) { let s = 0; for (const [k, w] of bank[m]) s += pow[k] * w; const v = Math.log10(Math.max(1e-10, s)); out[m * T + t] = v; if (v > top) top = v }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], top - 8) + 4) / 4
  return new ort.Tensor('float32', out, [1, MELS, T])
}

// ---------- picture to words ----------
const empty = () => new ort.Tensor('float32', new Float32Array(6 * 448 * 512), [6, 1, 448, 512])
const step = async (ids, off, k, v, kv) => dec.run({ tokens: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), in_n_layer_self_k_cache: kv[0], in_n_layer_self_v_cache: kv[1], n_layer_cross_k: k, n_layer_cross_v: v, offset: new ort.Tensor('int64', BigInt64Array.from([BigInt(off)]), [1]) })
const last = (r) => { const d = r.logits.data, V = r.logits.dims[2]; return d.subarray(d.length - V) }
function chance(l, i) { let m = -Infinity; for (const v of l) if (v > m) m = v; let s = 0; for (const v of l) s += Math.exp(v - m); return l[i] - m - Math.log(s) }
/** The same few words again and again: the network has lost its place. */
const looping = (o) => { for (let n = 1; n <= 24; n++) { let k = 1; while (o.length >= n * (k + 1) && o.slice(-n * (k + 1), -n * k || undefined).every((x, i) => x === o[o.length - n + i])) k++; if (k >= (n < 3 ? 8 : 4)) return n * k } return 0 }
async function read(x, lang) {
  const { n_layer_cross_k: k, n_layer_cross_v: v } = await enc.run({ mel: picture(x) })
  let r = await step([SOT], 0, k, v, [empty(), empty()]), l = last(r)
  const silent = Math.exp(chance(l, NOSPEECH))
  if (!lang) { let b = 0; for (let i = 1; i < LANGS.length; i++) if (l[LANG + i] > l[LANG + b]) b = i; lang = LANGS[b] }
  const head = [SOT, LANG + Math.max(0, LANGS.indexOf(lang)), TASK, NOTIME], out = []
  r = await step(head, 0, k, v, [empty(), empty()])
  let sum = 0, lost = false
  const most = Math.min(220, 12 + Math.ceil((x.length / RATE) * 9))
  while (out.length < most) {
    l = last(r)
    for (const i of QUIET) l[i] = -1e9
    if (!out.length) l[EOT] = l[220] = -1e9
    let b = 0; for (let i = 1; i <= EOT; i++) if (l[i] > l[b]) b = i
    sum += chance(l.subarray(0, EOT + 1), b)
    if (b === EOT) break
    out.push(b)
    const n = looping(out); if (n) { out.length -= n; lost = true; break }
    r = await step([b], head.length + out.length - 1, k, v, [r.out_n_layer_self_k_cache, r.out_n_layer_self_v_cache])
  }
  return { out, head, k, v, lang, silent, sure: sum / (out.length + 1), lost }
}
/** The cheapest way through the attention, from the first word and moment to the last. */
function path(w, n, T) {
  const cost = new Float32Array((n + 1) * (T + 1)).fill(Infinity), from = new Uint8Array((n + 1) * (T + 1)), W = T + 1
  cost[0] = 0
  for (let i = 1; i <= n; i++) for (let j = 1; j <= T; j++) { const a = cost[(i - 1) * W + j - 1], b = cost[(i - 1) * W + j], c = cost[i * W + j - 1], m = a < b && a < c ? 0 : b < a && b < c ? 1 : 2; cost[i * W + j] = [a, b, c][m] - w[(i - 1) * T + j - 1]; from[i * W + j] = m }
  const start = new Int32Array(n)
  for (let i = n, j = T; i > 0 && j > 0;) { start[i - 1] = j - 1; const m = from[i * W + j]; if (m !== 2) i--; if (m !== 1) j-- }
  return start
}
async function words(r, t0) {
  const all = [...r.head, ...r.out, EOT], a = (await step(all, 0, r.k, r.v, [empty(), empty()])).attention, T = a.dims[2], h = r.head.length, n = r.out.length + 1, w = new Float32Array(n * T), d = a.data
  for (let i = 0; i < n; i++) for (let j = 0; j < T; j++) { const s = []; for (let q = -3; q <= 3; q++) s.push(d[(h + i - 1) * T + Math.min(T - 1, Math.max(0, j + q))]); w[i * T + j] = s.sort((x, y) => x - y)[3] }
  for (let j = 0; j < T; j++) { let s = 0; for (let i = 0; i < n; i++) s += w[i * T + j] ** 2; s = Math.sqrt(s) || 1; for (let i = 0; i < n; i++) w[i * T + j] /= s }
  let m = 0; for (const v of w) m += v; m /= w.length; let sd = 0; for (const v of w) sd += (v - m) ** 2; sd = Math.sqrt(sd / w.length) || 1; for (let i = 0; i < w.length; i++) w[i] = (w[i] - m) / sd
  const at = path(w, n, T), list = [], split = /^(zh|ja|th|lo|my|km)$/.test(r.lang), utf = new TextDecoder()
  let part = []
  const close = (i) => { if (!part.length) return; const text = utf.decode(Uint8Array.from(part.flatMap((p) => p.b))).trim(), a = at[part[0].i] * 0.02 + t0, z = at[i] * 0.02 + t0; part = []; if (!text) return; if (list.length && /^[\p{P}]+$/u.test(text) && !/^[¿¡"“(]/.test(text)) { list[list.length - 1].w += text; list[list.length - 1].z = Math.max(list[list.length - 1].z, a); return } list.push({ w: text, a, z: Math.max(z, a + 0.06) }) }
  r.out.forEach((id, i) => { const b = table[id]; if (part.length && (b[0] === 32 || (split && (b[0] & 0xc0) !== 0x80))) close(i); part.push({ b, i }) })
  close(n - 1)
  return list
}
async function hear(x, lang) {
  const W = 320, loud = Float32Array.from({ length: Math.floor(x.length / W) }, (_, i) => { let s = 0; for (let j = 0; j < W; j++) s += x[i * W + j] ** 2; return Math.sqrt(s / W) }), top = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.95)] ?? 0
  if (top < 0.003) return { words: [], lang }
  // Each stretch of sound between silences is read on its own: a long silence inside makes the network skip what came before it.
  const all = [], max = 24 * 50, floor = Math.max(0.0025, top * 0.07), spans = []
  for (let i = 0; i < loud.length; i++) if (loud[i] > floor) { const l = spans[spans.length - 1]; if (l && i - l[1] < 35) l[1] = i + 1; else spans.push([i, i + 1]) }
  const parts = spans.filter(([a, z]) => z - a >= 6).flatMap(([a, z]) => {
    const o = []
    a = Math.max(0, a - 8); z = Math.min(loud.length, z + 10)
    while (z - a > max) { let best = a + max, low = Infinity; for (let k = a + max - 9 * 50; k < a + max - 14; k++) { let s = 0; for (let j = 0; j < 14; j++) s += loud[k + j]; if (s < low) { low = s; best = k + 7 } } o.push([a, best]); a = best }
    return [...o, [a, z]]
  })
  for (const [i, e] of parts) {
    const cut = (pad, skip = 0) => { const a = (i + skip) * W, o = new Float32Array(e * W - a + Math.round(pad * RATE)); o.set(x.subarray(a, e * W)); return o }
    let best = null, shift = 0
    for (const [pad, skip] of [[0.5, 0], [2.5, 0], [1.2, 12]]) { if (skip && e - i < 100) break; const r = await read(cut(pad, skip), lang); if (!best || (best.lost && !r.lost) || (best.lost === r.lost && r.sure > best.sure)) { best = r; shift = skip } if (!best.lost && best.sure > -0.8) break }
    if (best.out.length && best.sure > -1.15 && !(best.silent > 0.6 && best.sure < -0.7)) { if (e - i > 100) lang ||= best.lang; const till = (e * W) / RATE; all.push(...(await words(best, ((i + shift) * W) / RATE)).filter((w) => w.a < till).map((w) => ({ ...w, z: Math.min(w.z, till, w.a + 0.45 + w.w.length * 0.11) }))) }
    tell({ part: e / loud.length })
  }
  const end = x.length / RATE
  return { words: all.filter((w) => w.a < end).map((w) => ({ ...w, z: Math.min(end, Math.max(w.z, w.a + 0.06)) })), lang }
}
self.onmessage = async ({ data }) => {
  try {
    if (data.wasm) {
      ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.wasm.wasmBinary = data.wasm
      const open = (b) => ort.InferenceSession.create(new Uint8Array(b), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
      enc = await open(data.enc); dec = await open(data.dec)
      table = new TextDecoder().decode(data.table).split('\n').map((l) => { try { return Array.from(atob(l), (c) => c.charCodeAt(0)) } catch { return [] } })
      return tell({ ready: true })
    }
    tell({ done: await hear(data.sound, data.lang) })
  } catch (e) { tell({ error: String(e?.message ?? e) }) }
}
