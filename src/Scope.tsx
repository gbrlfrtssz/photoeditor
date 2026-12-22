import { useEffect, useRef, useState } from 'react'
import { Segments } from './chrome'

export type Bins = [Uint32Array, Uint32Array, Uint32Array]
export interface Pixels { data: Uint8ClampedArray; width: number; height: number; bins: Bins; black: number; white: number }
type Kind = 'histogram' | 'waveform' | 'vector'

/** Reads a small copy of a picture on the main thread: about 40,000 pixels, a few milliseconds. */
export function usePixels(url: string): Pixels | null {
  const [out, setOut] = useState<Pixels | null>(null)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (!url) return setOut(null)
    let stale = false
    const im = new Image()
    im.onload = () => {
      if (stale) return
      const c = (canvas.current ??= document.createElement('canvas')), s = 240 / Math.max(im.naturalWidth, im.naturalHeight)
      const w = (c.width = Math.max(1, Math.round(im.naturalWidth * s))), h = (c.height = Math.max(1, Math.round(im.naturalHeight * s)))
      const x = c.getContext('2d', { willReadFrequently: true })
      if (!x) return
      x.drawImage(im, 0, 0, w, h)
      const { data } = x.getImageData(0, 0, w, h), bins: Bins = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)]
      let black = 0, white = 0
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2]
        bins[0][r]++; bins[1][g]++; bins[2][b]++
        if (r < 2 && g < 2 && b < 2) black++
        if (r > 253 || g > 253 || b > 253) white++
      }
      setOut({ data, width: w, height: h, bins, black: (black / (w * h)) * 100, white: (white / (w * h)) * 100 })
    }
    im.src = url
    return () => { stale = true }
  }, [url])
  return out
}

const smooth = (b: Uint32Array) => { const o = new Float32Array(256); for (let i = 0; i < 256; i++) { let s = 0, n = 0; for (let k = -2; k <= 2; k++) if (b[i + k] !== undefined) { s += b[i + k]; n++ } o[i] = s / n } return o }
/** Heights 0..1. The two ends are left out of the scale so a clipped sky does not flatten the rest. */
export function curves(bins: Bins) {
  const s = bins.map(smooth), top = Math.max(1, ...s.map((b) => b.slice(3, 253).reduce((m, v) => Math.max(m, v), 0)))
  return s.map((b) => b.map((v) => Math.min(1, Math.sqrt(v / top) * 0.96)))
}

const INKS = ['226,84,80', '88,190,104', '86,134,236']
function drawHistogram(x: CanvasRenderingContext2D, w: number, h: number, now: Float32Array[], was: Float32Array[] | null) {
  x.strokeStyle = '#2f2f2f'; x.lineWidth = 1
  for (let i = 1; i < 4; i++) { const g = Math.round((w * i) / 4) + 0.5; x.beginPath(); x.moveTo(g, 0); x.lineTo(g, h); x.stroke() }
  const line = (b: Float32Array) => { for (let i = 0; i < 256; i++) x.lineTo((i / 255) * w, h - b[i] * h) }
  x.globalCompositeOperation = 'lighter'
  now.forEach((b, c) => { x.beginPath(); x.moveTo(0, h); line(b); x.lineTo(w, h); x.fillStyle = `rgba(${INKS[c]},0.4)`; x.fill(); x.beginPath(); line(b); x.strokeStyle = `rgba(${INKS[c]},0.75)`; x.stroke() })
  x.globalCompositeOperation = 'source-over'
  if (was) { const top = was[0].map((_, i) => Math.max(was[0][i], was[1][i], was[2][i])); x.beginPath(); line(top); x.strokeStyle = 'rgba(238,238,238,0.55)'; x.setLineDash([3, 3]); x.stroke(); x.setLineDash([]) }
}
function drawWave(x: CanvasRenderingContext2D, w: number, h: number, p: Pixels) {
  const W = p.width, H = 128, im = new ImageData(W * 3 + 8, H), step = im.width * 4
  const gain = 5200 / p.height
  for (let yy = 0, i = 0; yy < p.height; yy++) for (let xx = 0; xx < W; xx++, i += 4) for (let c = 0; c < 3; c++) {
    const q = (H - 1 - (p.data[i + c] >> 1)) * step + (c * (W + 4) + xx) * 4
    im.data[q + c] += gain; im.data[q + ((c + 1) % 3)] += gain * 0.3; im.data[q + ((c + 2) % 3)] += gain * 0.3; im.data[q + 3] = 255
  }
  paint(x, im, 0, 0, w, h)
  x.strokeStyle = 'rgba(255,255,255,0.13)'
  for (const v of [0.25, 0.5, 0.75]) { const g = Math.round(h * v) + 0.5; x.beginPath(); x.moveTo(0, g); x.lineTo(w, g); x.stroke() }
}
function drawVector(x: CanvasRenderingContext2D, w: number, h: number, p: Pixels) {
  const N = 128, im = new ImageData(N, N), d = Math.min(w, h) - 4, cx = w / 2, cy = h / 2, gain = 2.4e6 / (p.width * p.height)
  for (let i = 0; i < p.data.length; i += 4) {
    const r = p.data[i], g = p.data[i + 1], b = p.data[i + 2]
    const u = -0.1687 * r - 0.3313 * g + 0.5 * b, v = 0.5 * r - 0.4187 * g - 0.0813 * b
    const px = Math.round(N / 2 + (u / 128) * 63 * 1.500), py = Math.round(N / 2 - (v / 128) * 63 * 1.500)
    if (px < 0 || py < 0 || px >= N || py >= N) continue
    const q = (py * N + px) * 4, k = gain / (40 + Math.max(r, g, b))
    im.data[q] += k * (r + 30); im.data[q + 1] += k * (g + 30); im.data[q + 2] += k * (b + 30); im.data[q + 3] = 255
  }
  paint(x, im, cx - d / 2, cy - d / 2, d, d)
  x.strokeStyle = 'rgba(255,255,255,0.18)'
  for (const r of [0.5, 0.25]) { x.beginPath(); x.arc(cx, cy, d * r, 0, 7); x.stroke() }
  x.beginPath(); x.moveTo(cx - d / 2, cy); x.lineTo(cx + d / 2, cy); x.moveTo(cx, cy - d / 2); x.lineTo(cx, cy + d / 2); x.stroke()
  const a = (123 * Math.PI) / 180 // the line skin tones sit on
  x.strokeStyle = 'rgba(255,214,190,0.75)'; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * d * 0.5, cy - Math.sin(a) * d * 0.5); x.stroke()
}
let tile: HTMLCanvasElement | null = null
function paint(x: CanvasRenderingContext2D, im: ImageData, l: number, t: number, w: number, h: number) {
  tile ??= document.createElement('canvas')
  tile.width = im.width; tile.height = im.height
  tile.getContext('2d')!.putImageData(im, 0, 0)
  x.drawImage(tile, l, t, w, h)
}

const NAMES: Record<Kind, string> = { histogram: 'Histogram', waveform: 'Waveform', vector: 'Vectorscope' }
export default function Scope({ now, was }: { now: Pixels | null; was: Pixels | null }) {
  const [kind, setKind] = useState<Kind>('histogram')
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), shown = useRef<Float32Array[] | null>(null)
  const [size, setSize] = useState<[number, number]>([0, 0])
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    const c = canvas.current!, [w, h] = size, k = Math.min(2, devicePixelRatio || 1)
    if (!w || !h) return
    c.width = w * k; c.height = h * k
    const x = c.getContext('2d')!
    x.scale(k, k)
    if (!now) return
    if (kind === 'waveform') return drawWave(x, w, h, now)
    if (kind === 'vector') return drawVector(x, w, h, now)
    const to = curves(now.bins), from = shown.current ?? to, base = was && was !== now ? curves(was.bins) : null
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches, t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const f = still ? 1 : Math.min(1, Math.max(0, (t - t0) / 140)), at = to.map((b, i) => b.map((v, j) => from[i][j] + (v - from[i][j]) * f))
      shown.current = at
      x.clearRect(0, 0, w, h)
      drawHistogram(x, w, h, at, base)
      if (f < 1) raf = requestAnimationFrame(step)
    }
    step(t0)
    return () => cancelAnimationFrame(raf)
  }, [now, was, kind, size])
  const pc = (v: number) => (v >= 0.05 ? v.toFixed(1) : '0')
  return (
    <section aria-label="Scopes" className={`flex min-h-0 flex-col p-2 transition-[height] duration-200 sm:max-lg:h-full sm:max-lg:max-h-60 ${kind === 'vector' ? 'h-[190px] lg:h-[260px] min-[112.5rem]:h-[320px]' : 'h-[130px] lg:h-[178px] min-[112.5rem]:h-[230px]'}`}>
      <Segments label="Scope type" value={kind} options={Object.entries(NAMES) as [Kind, string][]} onChange={setKind} />
      <div ref={box} className="relative mt-1 min-h-0 flex-1 overflow-hidden bg-raven"><canvas ref={canvas} role="img" aria-label={`${NAMES[kind]} of the edited photo`} className="absolute inset-0 size-full" /></div>
      <p className="narrow num mt-1 flex justify-between gap-2 px-1 text-dim">
        <span className={now && now.black >= 1 ? 'text-powder' : ''}>Black {now ? pc(now.black) : '–'}%</span>
        {kind === 'histogram' && was && was !== now && <span className="truncate">Dashed: original</span>}{kind === 'vector' && <span className="truncate">Line: skin tones</span>}{kind === 'waveform' && <span className="truncate">Red, green, blue</span>}
        <span className={now && now.white >= 1 ? 'text-powder' : ''}>Clipped {now ? pc(now.white) : '–'}%</span>
      </p>
    </section>
  )
}
