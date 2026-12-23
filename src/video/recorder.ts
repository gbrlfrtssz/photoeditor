/* Opens the Windows screen recorder and brings the recording in. Only the installed app can do this; a page in a browser cannot start a program. */
import { desktopReady, type Desktop } from '../claude'

export type Recorder = { kind: 'record'; api: Desktop } | { kind: 'install' | 'open'; api: Desktop } | null
export async function recorder(): Promise<Recorder> {
  const api = await desktopReady
  try {
    if (api?.fs && api.childProcess) return (await api.os!.platform()) === 'win32' ? { kind: 'record', api } : null
    if (!api || !/Windows/.test(navigator.userAgent)) return null
    const s = await api.install.state()
    return s === 'available' ? { kind: 'install', api } : s === 'installed' && api.install.open ? { kind: 'open', api } : null
  } catch { return null }
}
const pause = (ms: number, stop: AbortSignal) => new Promise<void>((yes, no) => { const t = setTimeout(yes, ms); stop.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('Stopped', 'AbortError')) }, { once: true }) })
const refused = (e: unknown) => /^(EPERM|ENOSYS)/.test((e as Error).message ?? '')

/** Looks in the Videos folder and the folders directly in it, because Windows names the recordings folder in the person's language. */
export async function record(api: Desktop, say: (t: string) => void, stop: AbortSignal): Promise<File> {
  const fs = api.fs!, run = api.childProcess!, found = async (root: string) => {
    const out = new Map<string, { size: number; at: number }>(), look = async (dir: string, deep: boolean) => {
      for (const e of await fs.readdir(dir).catch(() => [])) {
        const p = `${dir}\\${e.name}`
        if (e.isDirectory && deep) await look(p, false)
        else if (e.isFile && /\.mp4$/i.test(e.name)) { const s = await fs.stat(p).catch(() => null); if (s) out.set(p, { size: s.size, at: s.mtimeMs }) }
      }
    }
    await look(root, true)
    return out
  }
  let root = ''
  try { root = (await run.exec(`powershell -NoProfile -Command "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('MyVideos')"`, { timeout: 15000 })).stdout.trim() } catch (e) {
    throw new Error(refused(e) ? 'The app was not allowed to open the recorder. Turn it on in the app\'s Permissions, or record with Windows + Shift + R and drop the file here.' : 'The recorder could not be opened. Press Windows + Shift + R, then drop the recording here.')
  }
  if (!root) throw new Error('Your Videos folder could not be found. Press Windows + Shift + R, then drop the recording here.')
  const before = await found(root), began = Date.now()
  await api.window?.hide().catch(() => {})
  await pause(500, stop)
  await run.exec('start "" "ms-screenclip://capture/video?user-agent=AIPhotographyAssistant&auto-save"', { timeout: 15000 }).catch(() => {})
  say('Draw a box around the reel, press Start, play the reel, then press Stop. If no recorder opened, press Windows + Shift + R.')
  let last = { path: '', size: -1 }
  while (Date.now() - began < 15 * 60e3) {
    await pause(1200, stop)
    const fresh = [...await found(root)].filter(([p, s]) => s.size > 0 && (before.get(p)?.at ?? 0) < s.at && s.at > began - 2000).sort((a, b) => b[1].at - a[1].at)[0]
    if (!fresh) continue
    // It is complete once it has stopped growing.
    if (last.path !== fresh[0] || last.size !== fresh[1].size) { last = { path: fresh[0], size: fresh[1].size }; continue }
    say('Bringing the recording in…')
    await api.window?.show().catch(() => {})
    try { return new File([await fs.readFile(fresh[0]) as Uint8Array<ArrayBuffer>], fresh[0].split('\\').pop()!, { type: 'video/mp4' }) } catch (e) {
      if (/^(EBUSY|EACCES|EPERM)/.test((e as Error).message)) { last.size = -1; continue }
      throw new Error('The recording was saved in your Videos folder, but it is too large to bring in by itself. Drop the file here.')
    }
  }
  throw new Error('No recording arrived. If you made one, look in your Videos folder and drop the file here.')
}
