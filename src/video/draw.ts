/* Draws one moment of the reel. The preview and the export both use this, so they match. */
import { drawCaption } from './captions'
import { starts, type Grid, type Reel, type Shot, type Words } from './model'

export type Frame = { image: CanvasImageSource; width: number; height: number } | null
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), out3 = (p: number) => 1 - (1 - p) ** 3, outX = (p: number) => (p >= 1 ? 1 : 1 - 2 ** (-9 * p))

const tiny = new WeakMap<object, OffscreenCanvas>()
/** A very small copy, which turns into a soft blur when it is stretched over the frame. */
function haze(f: NonNullable<Frame>, live: boolean) {
  const key = f.image as object, old = tiny.get(key)
  if (old && !live) return old
  const c = old ?? new OffscreenCanvas(18, 32), x = c.getContext('2d')!, s = Math.max(18 / f.width, 32 / f.height)
  x.imageSmoothingQuality = 'high'; x.filter = 'blur(1px)'
  x.drawImage(f.image, 9 - (f.width * s) / 2, 16 - (f.height * s) / 2, f.width * s, f.height * s)
  tiny.set(key, c)
  return c
}

function place(c: Ctx, W: number, H: number, s: Shot, f: Frame, p: number, secs: number, scale: number, dx: number, live: boolean, n: number) {
  if (!f) { c.fillStyle = '#111'; c.fillRect(0, 0, W, H); return }
  const e = 1 - (1 - clamp(p)) ** 1.5, q = e * 2 - 1
  let k = s.zoom * scale, mx = 0, my = 0
  if (s.motion === 'in') k *= 1 + 0.12 * e; else if (s.motion === 'out') k *= 1.12 - 0.12 * e; else if (s.motion !== 'still') k *= 1.08
  if (s.motion === 'left') mx = -q; if (s.motion === 'right') mx = q; if (s.motion === 'up') my = -q; if (s.motion === 'down') my = q
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'
  if (s.fit === 'fill') {
    k *= Math.max(W / f.width, H / f.height)
    const w = f.width * k, h = f.height * k, sx = w - W, sy = h - H, reach = W * (0.03 + 0.05 * secs)
    const x = clamp(s.x * w - W / 2 + mx * Math.min(sx / 2, reach), 0, sx), y = clamp(s.y * h - H / 2 + my * Math.min(sy / 2, reach), 0, sy)
    c.drawImage(f.image, dx - x, -y, w, h)
    return
  }
  const print = s.fit === 'print'
  if (print) { c.fillStyle = '#161616'; c.fillRect(dx, 0, W, H) } else { c.drawImage(haze(f, live), dx - W * 0.05, -H * 0.05, W * 1.1, H * 1.1); c.fillStyle = 'rgb(0 0 0 / 0.38)'; c.fillRect(dx, 0, W, H) }
  k *= Math.min((W * (print ? 0.84 : 1)) / f.width, (H * (print ? 0.7 : 0.86)) / f.height)
  const w = f.width * k, h = f.height * k
  c.save()
  c.translate(dx + W / 2 + mx * W * 0.025, H / 2 + my * W * 0.025)
  if (print) {
    c.rotate((n % 2 ? 1 : -1) * 0.014)
    const b = W * 0.028; c.shadowColor = 'rgb(0 0 0 / 0.3)'; c.shadowBlur = W * 0.035; c.shadowOffsetY = W * 0.012; c.fillStyle = '#fff'; c.fillRect(-w / 2 - b, -h / 2 - b, w + b * 2, h + b * 2); c.shadowColor = 'transparent'
  }
  c.drawImage(f.image, -w / 2, -h / 2, w, h)
  c.restore()
}

const FONT = {
  clean: { size: 0.062, line: 1.18, font: (p: number) => `600 ${p}px "Instrument Sans Variable", sans-serif` }, serif: { size: 0.132, line: 0.96, font: (p: number) => `italic 400 ${p}px "Instrument Serif", serif` },
  bold: { size: 0.125, line: 0.92, font: (p: number) => `700 ${p}px "Instrument Sans Variable", sans-serif` }, box: { size: 0.05, line: 1.62, font: (p: number) => `600 ${p}px "Instrument Sans Variable", sans-serif` } }
export const loadFonts = () => Promise.all(Object.values(FONT).map((f) => document.fonts.load(f.font(40), 'Aa')))

/** `t` seconds after the words appear, `left` seconds before they go. */
function write(c: Ctx, W: number, H: number, w: Words, t: number, left: number, dur: number, beat: number) {
  const st = FONT[w.style], text = w.text.trim()
  if (!text) return
  let px = W * st.size * (w.size / 100), lines: string[][] = []
  const wrap = () => {
    c.font = st.font(px); (c as CanvasRenderingContext2D).fontStretch = w.style === 'bold' ? 'condensed' : 'normal'; c.letterSpacing = `${(w.style === 'bold' || w.style === 'serif' ? -0.02 : 0) * px}px`
    const wide = (a: string[]) => c.measureText(a.join(' ')).width, para = text.split(/\n+/).map((l) => l.trim().split(/\s+/)), fill = (max: number) => para.flatMap((ws) => { const o: string[][] = [[]]; for (const x of ws) { const l = o[o.length - 1]; if (l.length && wide([...l, x]) > max) o.push([x]); else l.push(x) } return o })
    let max = W * 0.84
    const best = fill(max)
    while (max > W * 0.2 && fill(max - W * 0.03).length === best.length) max -= W * 0.03 // even line lengths
    lines = fill(max)
    return Math.max(...lines.map(wide))
  }
  for (let i = 0; i < 6; i++) { const w = wrap(); if (w <= W * 0.86) break; px *= (W * 0.85) / w }
  const all = lines.flat(), lh = px * st.line, high = lines.length * lh, mid = H * { top: 0.2, middle: 0.5, bottom: 0.7 }[w.place], top = clamp(mid - high / 2, H * 0.1, H * 0.8 - high)
  const gap = Math.min(beat, (dur * 0.6) / Math.max(1, all.length)), chars = clamp(t / Math.min(dur * 0.6, text.length * 0.055)) * all.join(' ').length
  const fadeOut = w.anim === 'none' ? 1 : clamp(left / 0.14), whole = w.anim === 'fade' ? clamp(t / 0.45) : w.anim === 'rise' ? clamp(t / 0.35) : 1
  c.save()
  c.textBaseline = 'middle'; c.textAlign = 'left'
  const space = c.measureText(' ').width
  let i = 0, passed = 0
  lines.forEach((l, n) => {
    const widths = l.map((x) => c.measureText(x).width), sum = widths.reduce((a, b) => a + b, 0) + space * (l.length - 1), y = top + lh * (n + 0.5) + (w.anim === 'rise' ? (1 - out3(whole)) * px * 0.7 : 0)
    let x = (W - sum) / 2
    const shown = w.anim === 'beat' ? l.filter((_, k) => t >= (i + k) * gap).length : l.length
    if (w.style === 'box' && shown && (w.anim !== 'type' || chars > passed)) { const ww = widths.slice(0, shown).reduce((a, b) => a + b, 0) + space * (shown - 1); c.globalAlpha = fadeOut * whole; c.fillStyle = '#fff'; c.beginPath(); c.roundRect((W - sum) / 2 - px * 0.5, y - lh * 0.47, (w.anim === 'beat' ? ww : sum) + px, lh * 0.94, px * 0.2); c.fill() }
    l.forEach((word, k) => {
      const age = t - i * gap, a = w.anim === 'beat' ? clamp(age / 0.09) : 1
      let text = word
      if (w.anim === 'type') text = word.slice(0, Math.max(0, Math.floor(chars - passed)))
      if (a > 0 && text) {
        const pop = w.anim === 'beat' ? 1 + 0.16 * (1 - outX(age / 0.4)) : 1
        c.save()
        c.globalAlpha = a * fadeOut * whole
        c.translate(x + widths[k] / 2, y); c.scale(pop, pop)
        if (w.style === 'box') c.fillStyle = '#131313'; else { c.fillStyle = '#fff'; c.shadowColor = 'rgb(0 0 0 / 0.55)'; c.shadowBlur = px * 0.35; c.shadowOffsetY = px * 0.03 }
        c.fillText(text, -widths[k] / 2, 0)
        c.restore()
      }
      x += widths[k] + space; i++; passed += word.length + 1
    })
  })
  c.restore()
}

/** How long the picture before is still needed after a cut. */
export const tail = (s: Shot, secs: number) => (s.enter === 'whip' ? Math.min(0.32, secs * 0.6) : s.enter === 'fade' ? Math.min(0.55, secs * 0.7) : 0)

/** `frame` gives the picture of a shot at a number of seconds after the shot began. */
export function draw(c: Ctx, W: number, H: number, reel: Reel, g: Grid, t: number, frame: (shot: Shot, secs: number, past: boolean) => Frame, isClip: (s: Shot) => boolean) {
  const at = starts(reel), n = reel.shots.length
  c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(0, 0, W, H)
  if (!n) return
  const beat = g.beat(t + 1e-4)
  let i = 0
  while (i < n - 1 && beat >= at[i + 1]) i++
  const s = reel.shots[i], a = g.time(at[i]), secs = g.time(at[i + 1]) - a, u = Math.max(0, t - a), p = u / secs
  const since = t - g.time(Math.floor(beat)), hit = reel.pulse && Math.floor(beat) > at[i] ? 1 + 0.03 * Math.exp(-since * 9) : 1
  const show = (k = 1, dx = 0) => place(c, W, H, s, frame(s, u, false), p, secs, hit * k, dx, isClip(s), i)
  const prev = reel.shots[i - 1], T = tail(s, secs), before = (dx = 0) => { if (prev) { const d = a - g.time(at[i - 1]); place(c, W, H, prev, frame(prev, d, true), 1, d, 1, dx, isClip(prev), i - 1) } else { c.fillStyle = '#000'; c.fillRect(dx, 0, W, H) } }
  /** Averages several positions, which looks like motion blur. */
  const smear = (m: number, f: (j: number) => void) => { for (let j = 0; j < m; j++) { c.globalAlpha = 1 / (j + 1); f(j / m) } c.globalAlpha = 1 }
  if (s.enter === 'whip' && u < T) { const go = (v: number) => (v < 0.5 ? 4 * v ** 3 : 1 - (2 - 2 * v) ** 3 / 2); smear(18, (j) => { const m = go(clamp((u + (j - 0.5) * 0.028) / T)); c.save(); before(-m * W); c.beginPath(); c.rect(W - m * W, 0, W, H); c.clip(); show(1, W - m * W); c.restore() }) }
  else if (s.enter === 'fade' && u < T) { before(); c.globalAlpha = clamp(u / T); show(); c.globalAlpha = 1 }
  else if (s.enter === 'zoom' && u < 0.4) smear(u < 0.2 ? 12 : 1, (j) => show(1 + 0.45 * (1 - outX(clamp((u + j * 0.035) / 0.4)))))
  else show()
  if (s.enter === 'flash' && u < 0.32) { c.globalAlpha = 0.92 * (1 - out3(u / 0.32)); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.globalAlpha = 1 }
  if (s.enter === 'shutter' && u < 0.3) { // six blades opening
    const r = out3(u / 0.3) * Math.hypot(W, H) * 0.62, turn = (1 - u / 0.3) * 0.9
    c.beginPath(); c.rect(0, 0, W, H)
    for (let k = 0; k < 6; k++) { const q = turn + (k * Math.PI) / 3; c[k ? 'lineTo' : 'moveTo'](W / 2 + r * Math.cos(q), H / 2 + r * Math.sin(q)) }
    c.closePath(); c.fillStyle = '#080808'; c.fill('evenodd')
  }
  const said = reel.caps.on && reel.said[s.media]
  if (said && said.length) drawCaption(c, W, H, reel.caps, said, s.from + u)
  const end = g.time(at[n])
  for (const w of reel.words) { const x = g.time(w.at), z = Math.min(end, g.time(w.at + w.beats)); if (t >= x - 1e-4 && t < z) write(c, W, H, w, t - x, z - t, z - x, g.time(w.at + 1) - x) }
}
