/** Reads the camera data of a JPEG, and keeps a copy to put back into the exported JPEG. */
export interface Exif { info: { label: string; value: string }[]; segment: Uint8Array | null; film: string | null; shot: Shot }
/** What matters for the lens. */
export interface Shot { camera: string; lens: string; focal: number; aperture: number }
const NOTHING: Shot = { camera: '', lens: '', focal: 0, aperture: 0 }

const FILM: Record<number, string> = { 0: 'provia', 0x120: 'astia', 0x200: 'velvia', 0x400: 'velvia', 0x500: 'pro-neg-std', 0x501: 'pro-neg-hi', 0x600: 'classic-chrome', 0x700: 'eterna', 0x800: 'classic-neg', 0x900: 'bleach-bypass', 0xa00: 'nostalgic-neg', 0xb00: 'reala-ace' }
const GREY: Record<number, string> = { 0x300: 'mono', 0x301: 'mono-r', 0x302: 'mono-y', 0x303: 'mono-g', 0x500: 'acros', 0x501: 'acros-r', 0x502: 'acros-y', 0x503: 'acros-g' }
/** The film simulation a Fujifilm camera notes in its own part of the EXIF. */
function shotOn(d: DataView, at: number, size: number): string | null {
  if (size < 20 || d.getUint32(at) !== 0x46554a49) return null // "FUJI"
  const o = at + d.getUint32(at + 8, true), n = d.getUint16(o, true)
  let film: string | null = null
  for (let i = 0; i < n; i++) {
    const e = o + 2 + i * 12, tag = d.getUint16(e, true), v = d.getUint16(e + 8, true)
    if (tag === 0x1003 && GREY[v]) return GREY[v]
    if (tag === 0x1401) film = FILM[v] ?? null
  }
  return film
}

export async function readExif(file: Blob): Promise<Exif> {
  const none: Exif = { info: [], segment: null, film: null, shot: NOTHING }
  try {
    const b = new Uint8Array(await file.slice(0, 262144).arrayBuffer()), v = new DataView(b.buffer)
    if (v.getUint16(0) !== 0xffd8) return none
    for (let p = 2; p < b.length - 10 && b[p] === 0xff && b[p + 1] !== 0xda; p += 2 + v.getUint16(p + 2)) {
      if (b[p + 1] !== 0xe1 || String.fromCharCode(...b.slice(p + 4, p + 8)) !== 'Exif') continue
      const seg = b.slice(p, p + 2 + v.getUint16(p + 2)), d = new DataView(seg.buffer), T = 10, le = d.getUint16(T) === 0x4949
      const u16 = (o: number) => d.getUint16(T + o, le), u32 = (o: number) => d.getUint32(T + o, le), tags: Record<number, string | number> = {}
      let film: string | null = null
      const ifd = (o: number) => {
        for (let i = 0, k = u16(o); i < k; i++) {
          const e = o + 2 + i * 12, tag = u16(e), type = u16(e + 2), c = u32(e + 4)
          if (tag === 0x927c) { try { film = shotOn(d, T + u32(e + 8), c) } catch { /* maker notes vary; not needed */ } }
          if (tag === 0x0112) d.setUint16(T + e + 8, 1, le) // the exported pixels are already upright
          if (type === 2) { const at = c > 4 ? u32(e + 8) : e + 8; tags[tag] = new TextDecoder().decode(seg.slice(T + at, T + at + c)).replace(/\0.*$/s, '').trim() }
          else if (type === 3) tags[tag] = u16(e + 8)
          else if (type === 4) tags[tag] = u32(e + 8)
          else if (type === 5) { const at = u32(e + 8), q = u32(at + 4); if (q) tags[tag] = u32(at) / q }
        }
      }
      ifd(u32(4))
      if (tags[0x8769]) ifd(tags[0x8769] as number)
      const t = tags[0x829a] as number, mm = tags[0x920a] as number, f = tags[0x829d] as number, one = (x: number) => String(Math.round(x * 10) / 10)
      const info = [['Camera', [...new Set(`${tags[0x10f] ?? ''} ${tags[0x110] ?? ''}`.split(' '))].join(' ').trim()], ['Lens', tags[0xa434]], ['Focal length', mm && `${one(mm)} mm`], ['Aperture', f && `f/${one(f)}`],
        ['Shutter', t && (t < 0.5 ? `1/${Math.round(1 / t)} s` : `${one(t)} s`)], ['ISO', tags[0x8827]], ['Taken', tags[0x9003]]]
      return { info: info.filter(([, x]) => x).map(([label, value]) => ({ label: String(label), value: String(value) })), segment: seg, film, shot: { camera: String(tags[0x110] ?? ''), lens: String(tags[0xa434] ?? ''), focal: Number(mm) || 0, aperture: Number(f) || 0 } }
    }
  } catch { /* unreadable camera data never blocks the photo */ }
  return none
}
export const withExif = (jpeg: Blob, segment: Uint8Array | null) => (segment ? new Blob([jpeg.slice(0, 2), segment as Uint8Array<ArrayBuffer>, jpeg.slice(2)], { type: 'image/jpeg' }) : jpeg)

export type Tags = Record<number, string | number>
const KEEP: [number, 'text' | 'ratio' | 'short'][] = [[0x829a, 'ratio'], [0x829d, 'ratio'], [0x8827, 'short'], [0x9003, 'text'], [0x920a, 'ratio'], [0xa434, 'text']]
/** The lists of camera data that start at `T`, in any file built like a TIFF. */
export function readTags(b: Uint8Array, T: number): Tags {
  const out: Tags = {}
  try {
    const d = new DataView(b.buffer, b.byteOffset + T, b.length - T), le = d.getUint16(0) === 0x4949, u16 = (o: number) => d.getUint16(o, le), u32 = (o: number) => d.getUint32(o, le)
    const ifd = (o: number, deep: boolean) => { for (let i = 0, k = u16(o); i < k && k < 400; i++) {
      const e = o + 2 + i * 12, tag = u16(e), type = u16(e + 2), c = u32(e + 4)
      if (type === 2 && c < 400) { const at = c > 4 ? u32(e + 8) : e + 8; out[tag] = new TextDecoder().decode(b.slice(T + at, T + at + c)).replace(/\0.*$/s, '').trim() }
      else if (type === 3) out[tag] = u16(e + 8); else if (type === 4) out[tag] = u32(e + 8)
      else if (type === 5) { const at = u32(e + 8), q = u32(at + 4); if (q) out[tag] = u32(at) / q }
      if (tag === 0x8769 && deep) try { ifd(u32(e + 8), false) } catch { /* the first list is enough */ }
    } }
    ifd(u32(4), true)
  } catch { /* what was read so far */ }
  return out
}
/** Camera data for a new JPEG, made from tags: camera, lens, exposure and date. Nothing about the place. */
export function segmentOf(t: Tags): Uint8Array | null {
  if (!t[0x110] && !t[0x829d]) return null
  const head: [number, 'text' | 'short' | 'long', string | number][] = [...([[0x10f, 'text'], [0x110, 'text']] as const).filter(([k]) => t[k]).map(([k, y]) => [k, y, String(t[k])] as [number, 'text', string]), [0x112, 'short', 1], [0x8769, 'long', 0]]
  const sub = [...KEEP.filter(([k]) => t[k]).map(([k, y]) => [k, y, t[k]] as [number, 'text' | 'ratio' | 'short' | 'long', string | number]), [0xa002, 'long', 1] as [number, 'long', number], [0xa003, 'long', 1] as [number, 'long', number]]
  const b = new Uint8Array(4096), d = new DataView(b.buffer), T = 10, sub0 = 8 + 2 + head.length * 12 + 4; let more = sub0 + 2 + sub.length * 12 + 4
  const put = (at: number, list: typeof sub) => { d.setUint16(T + at, list.length, true); list.forEach(([tag, type, v], i) => {
    const e = T + at + 2 + i * 12; d.setUint16(e, tag, true)
    if (type === 'text') { const s = new TextEncoder().encode(String(v).slice(0, 120)); d.setUint16(e + 2, 2, true); d.setUint32(e + 4, s.length + 1, true); if (s.length > 3) { d.setUint32(e + 8, more, true); b.set(s, T + more); more += (s.length + 2) & ~1 } else b.set(s, e + 8) }
    else if (type === 'ratio') { const n = Number(v), k = n > 0 && n < 0.4 ? [1, Math.round(1 / n)] : [Math.round(n * 100), 100]; d.setUint16(e + 2, 5, true); d.setUint32(e + 4, 1, true); d.setUint32(e + 8, more, true); d.setUint32(T + more, k[0], true); d.setUint32(T + more + 4, k[1], true); more += 8 }
    else { d.setUint16(e + 2, type === 'short' ? 3 : 4, true); d.setUint32(e + 4, 1, true); if (type === 'short') d.setUint16(e + 8, Number(v), true); else d.setUint32(e + 8, tag === 0x8769 ? sub0 : Number(v), true) }
  }) }
  put(8, head as typeof sub); put(sub0, sub)
  const size = T + more; b.set([0xff, 0xe1, (size - 2) >> 8, (size - 2) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 42, 0, 8, 0, 0, 0])
  return b.slice(0, size)
}

export const isRaf = (f: File) => /\.raf$/i.test(f.name)
/** A Fujifilm RAF carries a JPEG developed by the camera. Its position is written in the file header. */
export async function rafJpeg(file: File): Promise<Blob> {
  const head = await file.slice(0, 160).arrayBuffer(), v = new DataView(head)
  if (head.byteLength < 100 || new TextDecoder().decode(head.slice(0, 15)) !== 'FUJIFILMCCD-RAW') throw new Error('This does not look like a Fujifilm RAF file. It may be damaged.')
  const at = v.getUint32(84), size = v.getUint32(88), jpeg = file.slice(at, at + size, 'image/jpeg'), mark = new Uint8Array(await jpeg.slice(0, 2).arrayBuffer())
  if (!size || mark[0] !== 0xff || mark[1] !== 0xd8) throw new Error('No picture could be read from this RAF file.')
  return jpeg
}
