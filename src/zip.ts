/** Puts finished files into one ZIP. They are stored as they are, because JPG and PNG are compressed already. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
async function crc(b: Blob) { let c = 0xffffffff; for (const x of new Uint8Array(await b.arrayBuffer())) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
export async function zip(files: { name: string; data: Blob }[]): Promise<Blob> {
  const parts: BlobPart[] = [], index: BlobPart[] = [], t = new Date(), time = (t.getHours() << 11) | (t.getMinutes() << 5) | (t.getSeconds() >> 1), day = ((t.getFullYear() - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate()
  let at = 0, listed = 0
  for (const { name, data } of files) {
    const id = new TextEncoder().encode(name), sum = await crc(data)
    const head = (dir: boolean) => {
      const h = new DataView(new ArrayBuffer(dir ? 46 : 30)), o = dir ? 6 : 4
      h.setUint32(0, dir ? 0x02014b50 : 0x04034b50, true); if (dir) { h.setUint16(4, 20, true); h.setUint32(42, at, true) }
      h.setUint16(o, 20, true); h.setUint16(o + 2, 0x800, true); h.setUint16(o + 6, time, true); h.setUint16(o + 8, day, true); h.setUint32(o + 10, sum, true); h.setUint32(o + 14, data.size, true); h.setUint32(o + 18, data.size, true); h.setUint16(o + 22, id.length, true)
      return h.buffer
    }
    parts.push(head(false), id, data); index.push(head(true), id); listed += 46 + id.length; at += 30 + id.length + data.size
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, listed, true); end.setUint32(16, at, true)
  return new Blob([...parts, ...index, end.buffer], { type: 'application/zip' })
}
