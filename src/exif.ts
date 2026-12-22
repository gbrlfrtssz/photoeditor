/** Reads the camera data of a JPEG, and keeps a copy to put back into the exported JPEG. */
export interface Exif { info: { label: string; value: string }[]; segment: Uint8Array | null; film: string | null }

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
  const none: Exif = { info: [], segment: null, film: null }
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
      return { info: info.filter(([, x]) => x).map(([label, value]) => ({ label: String(label), value: String(value) })), segment: seg, film }
    }
  } catch { /* unreadable camera data never blocks the photo */ }
  return none
}
export const withExif = (jpeg: Blob, segment: Uint8Array | null) => (segment ? new Blob([jpeg.slice(0, 2), segment as Uint8Array<ArrayBuffer>, jpeg.slice(2)], { type: 'image/jpeg' }) : jpeg)

export const isRaf = (f: File) => /\.raf$/i.test(f.name)
/** A Fujifilm RAF carries a JPEG developed by the camera. Its position is written in the file header. */
export async function rafJpeg(file: File): Promise<Blob> {
  const head = await file.slice(0, 160).arrayBuffer(), v = new DataView(head)
  if (head.byteLength < 100 || new TextDecoder().decode(head.slice(0, 15)) !== 'FUJIFILMCCD-RAW') throw new Error('This does not look like a Fujifilm RAF file. It may be damaged.')
  const at = v.getUint32(84), size = v.getUint32(88), jpeg = file.slice(at, at + size, 'image/jpeg'), mark = new Uint8Array(await jpeg.slice(0, 2).arrayBuffer())
  if (!size || mark[0] !== 0xff || mark[1] !== 0xd8) throw new Error('No picture could be read from this RAF file.')
  return jpeg
}
