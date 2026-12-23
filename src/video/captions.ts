/* The words people say, on the picture. They belong to the clip, so they follow it when its shot is moved, cut or trimmed. */
import type { Caps, CapLook, Reel, Said, Shot } from './model'

export const CAP_LOOKS: [CapLook, string][] = [['plain', 'Plain'], ['box', 'Box'], ['mark', 'Word by word']]
export const CAP_MANY: [string, string][] = [['1', '1 word'], ['3', '3 words'], ['6', 'A line']]
export interface Line { a: number; z: number; from: number; words: Said[] }
const memo = new WeakMap<Said[], Map<number, Line[]>>()
/** Short lines that end where a sentence or a breath does. */
export function linesOf(said: Said[], many: number): Line[] {
  const kept = memo.get(said)?.get(many)
  if (kept) return kept
  const out: Line[] = [], most = many === 1 ? 1 : many <= 3 ? 20 : 34
  said.forEach((s, i) => {
    const l = out[out.length - 1], before = said[i - 1]
    if (l && l.words.length < many && s.a - before.z < 0.45 && !/[.!?…]$/.test(before.w) && !(l.words.length > 1 && /[,;:]$/.test(before.w)) && [...l.words, s].map((x) => x.w).join(' ').length <= most) { l.words.push(s); l.z = s.z } else out.push({ a: s.a, z: s.z, from: i, words: [s] })
  })
  // A line stays until the next one when there is hardly a gap, so it does not flicker.
  out.forEach((l, i) => { const n = out[i + 1]; l.z = n ? (n.a - l.z < 0.5 ? n.a : l.z + 0.2) : l.z + 0.3 })
  if (!memo.has(said)) memo.set(said, new Map())
  memo.get(said)!.set(many, out)
  return out
}

const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '')
/** Puts corrected text on the old times: words that stayed keep theirs, new ones share the time between their neighbours. */
export function retime(old: Said[], text: string): Said[] {
  const now = text.trim().split(/\s+/).filter(Boolean), n = old.length, m = now.length
  if (!m || !n) return []
  if (n === m) return now.map((w, i) => ({ ...old[i], w }))
  const c = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i && j ? 0 : i + j)))
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) c[i][j] = Math.min(c[i - 1][j] + 1, c[i][j - 1] + 1, c[i - 1][j - 1] + (plain(old[i - 1].w) === plain(now[j - 1]) ? 0 : 1.2))
  const at: (Said | null)[] = now.map(() => null)
  for (let i = n, j = m; i && j;) { const same = plain(old[i - 1].w) === plain(now[j - 1]); if (c[i][j] === c[i - 1][j - 1] + (same ? 0 : 1.2)) { at[j - 1] = old[i - 1]; i--; j-- } else if (c[i][j] === c[i - 1][j] + 1) i--; else j-- }
  const out: Said[] = []
  for (let j = 0; j < m;) {
    const hit = at[j]
    if (hit) { out.push({ ...hit, w: now[j++] }); continue }
    let k = j; while (k < m && !at[k]) k++
    // Too little room between the neighbours: take some of the word before.
    const next = k < m ? at[k]!.a : old[n - 1].z, prev = out[out.length - 1]
    let from = prev ? prev.z : old[0].a
    if (next - from < 0.12 * (k - j) && prev) { from = prev.a + (prev.z - prev.a) / (k - j + 1); prev.z = from }
    const len = Math.max(0.05, (next - from) / (k - j))
    for (let q = j; q < k; q++) out.push({ w: now[q], a: from + (q - j) * len, z: from + (q - j + 1) * len })
    j = k
  }
  return out
}
/** Edits one line of the list and leaves the rest alone. */
export const rewrite = (said: Said[], l: Line, text: string) => { const old = said.slice(l.from, l.from + l.words.length); return [...said.slice(0, l.from), ...(text.trim() ? retime(old, text) : []), ...said.slice(l.from + l.words.length)] }

export const soundOf = (r: Reel, s: Shot) => s.sound ?? (r.said[s.media]?.length ? 100 : 0)

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
/** `t` is the moment inside the clip. */
export function drawCaption(c: Ctx, W: number, H: number, caps: Caps, said: Said[], t: number) {
  const l = linesOf(said, caps.many).find((x) => t >= x.a - 0.04 && t < x.z)
  if (!l) return
  let px = W * 0.068 * (caps.size / 100) * (caps.many === 1 ? 1.45 : 1)
  c.save()
  c.textBaseline = 'middle'; c.textAlign = 'left'; (c as CanvasRenderingContext2D).fontStretch = 'normal'; c.letterSpacing = '0px'
  const font = () => { c.font = `700 ${px}px "Instrument Sans Variable", sans-serif` }, wide = (a: Said[]) => c.measureText(a.map((x) => x.w).join(' ')).width
  font()
  const rows: Said[][] = [[]]
  for (const w of l.words) { const r = rows[rows.length - 1]; if (r.length && wide([...r, w]) > W * 0.8) rows.push([w]); else r.push(w) }
  const most = Math.max(...rows.map(wide)); if (most > W * 0.86) { px *= (W * 0.86) / most; font() }
  const lh = px * (caps.look === 'box' ? 1.5 : 1.22), top = Math.min(H * 0.9, Math.max(H * 0.1, H * (caps.place / 100) - (rows.length * lh) / 2)), space = c.measureText(' ').width, pop = Math.min(1, (t - l.a + 0.06) / 0.12), grow = 0.9 + 0.1 * (1 - (1 - pop) ** 3)
  c.translate(W / 2, top + (rows.length * lh) / 2); c.scale(grow, grow)
  rows.forEach((r, n) => {
    const w = wide(r), y = (n + 0.5) * lh - (rows.length * lh) / 2
    let x = -w / 2
    if (caps.look === 'box') { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(x - px * 0.4, y - lh * 0.48, w + px * 0.8, lh * 0.96, px * 0.22); c.fill() }
    for (const s of r) {
      const on = t >= s.a - 0.03, now = on && t < s.z + 0.02, ww = c.measureText(s.w).width
      if (caps.look === 'mark' && now) { c.fillStyle = '#b3d1e8'; c.beginPath(); c.roundRect(x - px * 0.16, y - px * 0.6, ww + px * 0.32, px * 1.2, px * 0.2); c.fill() }
      if (caps.look === 'box' || (caps.look === 'mark' && now)) c.fillStyle = '#131313'
      else { c.fillStyle = '#fff'; c.shadowColor = 'rgb(0 0 0 / 0.7)'; c.shadowBlur = px * 0.32; c.shadowOffsetY = px * 0.03 }
      c.fillText(s.w, x, y); c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0
      x += ww + space
    }
  })
  c.restore()
}
