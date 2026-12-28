/* Takes something out of the photo: MI-GAN paints what could be behind it, in a square around the stroke. */
import { infer } from './ai/net'
import { run } from './engineClient'

const N = 512
export type Kind = 'jpeg' | 'raw'
/** A square of the photo, N x N, with how much of it to use as its alpha. */
export interface Patch { x: number; y: number; side: number; W: number; H: number; px: Uint8ClampedArray }
/** The stroke is in 0..1 of the frame, with its width in 0..1 of the long edge. The RAW and the camera's JPEG each have their own patch. */
export interface Spot { id: string; on: boolean; size: number; points: [number, number][]; thumb: string; patch: Partial<Record<Kind, Patch>> }
export const patches = (l: Spot[], kind: Kind) => l.filter((s) => s.on).flatMap((s) => s.patch[kind] ?? s.patch[kind === 'raw' ? 'jpeg' : 'raw'] ?? [])
const surface = (w: number, h: number) => { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d', { willReadFrequently: true })!] as const }

/** Paints one stroke away. `under` are the patches already on the photo. */
export async function erase(id: string, kind: Kind, W: number, H: number, s: Pick<Spot, 'size' | 'points'>, under: Patch[]): Promise<{ patch: Patch; thumb: string } | null> {
  const long = Math.max(W, H), r = (s.size * long) / 2, P = s.points.map(([x, y]) => [x * W, y * H]), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), lo = (v: number[]) => v.reduce((a, b) => Math.min(a, b)), hi = (v: number[]) => v.reduce((a, b) => Math.max(a, b))
  const x0 = lo(xs) - r, x1 = hi(xs) + r, y0 = lo(ys) - r, y1 = hi(ys) + r
  const side = Math.round(Math.min(W, H, Math.max(320, Math.max(x1 - x0, y1 - y0) * 2.2))), sx = Math.round(Math.min(W - side, Math.max(0, (x0 + x1 - side) / 2))), sy = Math.round(Math.min(H - side, Math.max(0, (y0 + y1 - side) / 2)))
  const [ac, a] = surface(N, N); a.putImageData(await run<ImageData>('region', { id, kind, x: sx, y: sy, side, n: N, spots: under }), 0, 0)
  const [mc, m] = surface(N, N), k = N / side
  m.lineCap = m.lineJoin = 'round'; m.lineWidth = Math.max(8, 2 * r * k); m.strokeStyle = m.fillStyle = '#fff'; m.beginPath(); P.forEach(([x, y], i) => m[i ? 'lineTo' : 'moveTo']((x - sx) * k, (y - sy) * k)); if (P.length < 2) m.lineTo((P[0][0] - sx) * k + 0.1, (P[0][1] - sy) * k); m.stroke()
  if (P.length > 8) { const e = P[P.length - 1]; if (Math.hypot(P[0][0] - e[0], P[0][1] - e[1]) < 3 * r) m.fill() } // a closed ring takes what is inside it too
  const px = a.getImageData(0, 0, N, N).data, mk = m.getImageData(0, 0, N, N).data, n = N * N, x = new Float32Array(4 * n)
  let some = false
  for (let i = 0; i < n; i++) { const hole = mk[i * 4 + 3] > 40 ? 1 : 0; if (hole) some = true; x[i] = 0.5 - hole; for (let c = 0; c < 3; c++) x[(c + 1) * n + i] = (px[i * 4 + c] / 127.5 - 1) * (1 - hole) }
  if (!some) return null
  const [y] = await infer('fill', { 0: [x, [1, 4, N, N]] }), [, q] = surface(N, N)
  // The rim of the patch is soft. Just outside the stroke the network's picture is the photo itself, so nothing shows there.
  q.filter = 'blur(2px)'; q.drawImage(mc, 0, 0); q.filter = 'none'
  const soft = q.getImageData(0, 0, N, N).data, out = new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) out[i * 4 + c] = y[c * n + i] * 127.5 + 127.5; out[i * 4 + 3] = mk[i * 4 + 3] > 40 ? 255 : soft[i * 4 + 3] }
  const [t, u] = surface(120, 80), tw = Math.min(N, Math.max(60, (x1 - x0) * k * 1.5)), th = tw / 1.5
  u.drawImage(ac, Math.min(N - tw, Math.max(0, ((x0 + x1) / 2 - sx) * k - tw / 2)), Math.min(N - th, Math.max(0, ((y0 + y1) / 2 - sy) * k - th / 2)), tw, th, 0, 0, 120, 80)
  const small = await t.convertToBlob({ type: 'image/jpeg', quality: 0.8 }), thumb = await new Promise<string>((yes) => { const f = new FileReader(); f.onload = () => yes(f.result as string); f.readAsDataURL(small) })
  return { patch: { x: sx, y: sy, side, W, H, px: out }, thumb }
}
