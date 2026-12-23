/* Free photos from Flickr, Wikimedia Commons and museums, through Openverse. A page in a browser may not load pictures from
 * other sites, so this only works in the installed app, where curl (part of Windows, macOS and most Linux systems) fetches them. */
import { desktopReady, type Desktop } from './claude'
import { find, used } from './Unsplash'

export interface Found { id: string; title: string; by: string; licence: string; page: string; full: string; small: string; thumb: string; unsplash?: boolean }
export async function gallery(): Promise<{ api: Desktop; ready: boolean; install: 'request' | 'open' | null } | null> {
  const api = await desktopReady
  if (!api) return null
  if (api.fs && api.childProcess && api.os) return { api, ready: true, install: null }
  const s = await api.install?.state().catch(() => '')
  return s === 'available' ? { api, ready: false, install: 'request' } : s === 'installed' && api.install.open ? { api, ready: false, install: 'open' } : null
}
/** Only https addresses, re-encoded, so nothing in an answer can add a line to curl's settings. */
const safe = (v: unknown) => { try { const u = new URL(String(v)); return u.protocol === 'https:' ? u.href.replace(/["\\\r\n]/g, encodeURIComponent) : '' } catch { return '' } }
/** The settings go in through standard input, so no address ever reaches a command line. */
async function curl(api: Desktop, settings: string[], timeout: number) {
  const win = (await api.os!.platform()) === 'win32'
  try { return await api.childProcess!.exec(`${win ? 'curl.exe' : 'curl'} -K -`, { timeout, input: ['silent', 'location', 'proto = "=https"', 'proto-redir = "=https"', 'max-time = 25', 'user-agent = "AIPhotographyAssistant/1.0"', ...settings].join('\n') + '\n' }) } catch (e) {
    throw new Error(/^(EPERM|ENOSYS)/.test((e as Error).message ?? '') ? 'The app was not allowed to fetch photos. Turn it on in the app\'s Permissions, or copy photos from the sites linked here.' : 'The search did not finish. Check the connection and try again.')
  }
}
let count = 0
/** Downloads several pictures at once into the temporary folder, reads them and removes them again. */
async function fetchAll(api: Desktop, urls: string[]): Promise<(Blob | null)[]> {
  const dir = (await api.os!.tmpdir()).replace(/\\/g, '/').replace(/\/$/, ''), files = urls.map(() => `${dir}/photo-assistant-${Date.now()}-${++count}.img`)
  const settings = urls.flatMap((u, i) => (u ? [`url = "${u}"`, `output = "${files[i]}"`] : []))
  if (settings.length) await curl(api, ['parallel', 'parallel-max = 6', 'fail', 'max-filesize = 40000000', ...settings], 60e3)
  return Promise.all(files.map(async (f, i) => {
    if (!urls[i]) return null
    try {
      const b = await api.fs!.readFile(f)
      api.fs!.rm(f, { force: true }).catch(() => {})
      const type = b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b[8] === 0x57 && b[9] === 0x45 ? 'image/webp' : ''
      return type ? new Blob([b as Uint8Array<ArrayBuffer>], { type }) : null
    } catch { return null }
  }))
}
const withThumbs = async (api: Desktop, found: Omit<Found, 'thumb'>[]): Promise<Found[]> => { const blobs = await fetchAll(api, found.map((f) => f.small)); return found.flatMap((f, i) => (blobs[i] ? [{ ...f, thumb: URL.createObjectURL(blobs[i]) }] : [])) }
/** Unsplash through the person's own connector; its pictures come the same way as the others. */
export async function searchUnsplash(api: Desktop, query: string, page: number): Promise<Found[]> {
  if (page > 1) return []
  const { items } = await find(query).catch(() => { throw new Error('Unsplash did not answer. Check that it is connected to Claude, then try again.') })
  return withThumbs(api, items.map((x) => ({ id: x.id, title: x.title, by: x.by, licence: 'Unsplash', page: x.page, full: safe(x.image), small: safe(x.small), unsplash: true })))
}
export async function search(api: Desktop, query: string, page: number): Promise<Found[]> {
  const q = new URLSearchParams({ q: query, page: String(page), page_size: '20', category: 'photograph', mature: 'false' }), r = await curl(api, [`url = "https://api.openverse.org/v1/images/?${q}"`], 30e3)
  let data: { results?: Record<string, unknown>[] }
  try { data = JSON.parse(r.stdout) } catch { throw new Error('Openverse did not answer. Wait a little and try again.') }
  if (!Array.isArray(data.results)) { if (page > 1) return []; throw new Error('Openverse is limiting searches right now. Wait a minute and try again.') }
  const found = data.results.map((x) => ({ id: String(x.id), title: String(x.title ?? 'Untitled').slice(0, 120), by: String(x.creator ?? 'Unknown').slice(0, 80), licence: `${x.license === 'pdm' ? 'Public domain' : `CC ${String(x.license ?? '').toUpperCase()}`} ${x.license_version ?? ''}`.trim(), page: safe(x.foreign_landing_url), full: safe(x.url), small: safe(x.thumbnail) }))
  return withThumbs(api, found)
}
/** The full pictures of what was picked. One that its site no longer serves comes in at the preview's size. */
export async function bring(api: Desktop, picked: Found[]): Promise<File[]> {
  picked.forEach((f) => f.unsplash && used(f.id))
  const big = await fetchAll(api, picked.map((f) => f.full))
  return Promise.all(picked.map(async (f, i) => { const b = big[i] ?? (await (await fetch(f.thumb)).blob()); return new File([b], `${f.title.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'Openverse'} by ${f.by.replace(/[^\p{L}\p{N} ._-]/gu, '')}.${b.type.split('/')[1]}`, { type: b.type }) }))
}
