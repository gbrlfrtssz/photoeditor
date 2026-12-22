/* Turns whatever a drop or a paste carries into picture files, or into a sentence that says why it could not. */
export type Pickup = { files: File[]; note: string }

const NATIVE = ['image/jpeg', 'image/png', 'image/webp']
const DATA = /^data:image\/(?:jpeg|png|webp|gif|avif);base64,/i

function fromData(url: string): File | null {
  const head = DATA.exec(url)
  if (!head) return null
  try {
    const type = head[0].slice(5, head[0].indexOf(';')).toLowerCase(), raw = atob(url.slice(head[0].length).replace(/\s/g, ''))
    return new File([Uint8Array.from(raw, (c) => c.charCodeAt(0))], `copied.${type.split('/')[1]}`, { type })
  } catch { return null }
}

/** Sites such as Unsplash send AVIF. The browser can read it, so hand the editor a JPEG. */
async function readable(file: File): Promise<File | null> {
  if (NATIVE.includes(file.type)) return file
  try {
    const bitmap = await createImageBitmap(file), canvas = document.createElement('canvas')
    canvas.width = bitmap.width; canvas.height = bitmap.height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    bitmap.close()
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.95))
    return blob && new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch { return null }
}

export async function openPictures(list: File[]): Promise<Pickup> {
  const files = (await Promise.all(list.map(readable))).filter((f) => f !== null)
  if (files.length) return { files, note: '' }
  return { files, note: `${list[0]?.name || 'That file'} is not a picture this page can open. Use JPG, PNG, WebP, AVIF or GIF.` }
}

/** Call this inside the drop or paste event: the browser empties the data once the event is over. */
export function readTransfer(data: DataTransfer | null, how: 'drop' | 'paste'): Promise<Pickup> {
  const files = [...(data?.files ?? [])]
  if (files.length) return openPictures(files)
  const get = (t: string) => data?.getData(t) ?? ''
  const pictures = [...new DOMParser().parseFromString(get('text/html'), 'text/html').images].map((i) => i.getAttribute('src') ?? '')
  const uri = get('text/uri-list').split(/\r?\n/).find((l) => l && !l.startsWith('#')) ?? '', text = get('text/plain').trim()
  const inline = [...pictures, uri, text].map(fromData).find((f) => f !== null)
  if (inline) return openPictures([inline])
  const link = [uri, text, ...pictures].find((u) => /^https?:\/\/\S+$/i.test(u))
  const say = (note: string) => Promise.resolve({ files: [], note })
  if (link) {
    let from = ''
    try { from = ` to ${new URL(link).hostname.replace(/^www\./, '')}` } catch { /* say it without the site */ }
    return say(`That was only a link${from}, and this page is not allowed to open links. ${how === 'drop' ? 'Copy the photo itself and paste it, or save it and drop the file.' : 'Choose Copy image, not Copy image address or Copy link. Or save the photo and drop the file.'}`)
  }
  return say(how === 'paste' ? (text ? 'The clipboard holds text, not a photo. Copy the photo again, then paste.' : 'No photo has been copied yet.') : 'No photo came with that. Copy it and paste, or save it and drop the file.')
}
