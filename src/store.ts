/* Keeps the work in this browser: the photos, their edits and the looks of one's own. Nothing leaves the device. */
import type { Work } from './Roll'
import type { Config, Measured } from './types'

export interface Mine { id: string; name: string; config: Config }
export interface Kept {
  v: 1; at: number; open: string | null; hand: string
  shots: { id: string; name: string; film: string | null; small: Blob; work: Work }[]
  refs: { id: string; name: string; blob: Blob; width: number; height: number; measured: Measured }[]
}
let db: Promise<IDBDatabase> | null = null
const open = () => (db ??= new Promise<IDBDatabase>((yes, no) => { const r = indexedDB.open('afterframe', 1); r.onupgradeneeded = () => { r.result.createObjectStore('state'); r.result.createObjectStore('files') }; r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')) }).catch((e) => { db = null; throw e }))
const ask = <T,>(r: IDBRequest<T>) => new Promise<T>((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error) })
const get = async <T,>(store: string, key: string) => ask<T | undefined>((await open()).transaction(store).objectStore(store).get(key))

export const readKept = async () => { try { const k = await get<Kept>('state', 'now'); return k?.v === 1 && k.shots.length ? k : null } catch { return null } }
export const readMine = async () => { try { return (await get<Mine[]>('state', 'mine')) ?? [] } catch { return [] } }
export const readFile = (id: string) => get<File>('files', id)
/** The looks alone, for when no photo is open. */
export const keepMine = async (mine: Mine[]) => { const t = (await open()).transaction('state', 'readwrite'); t.objectStore('state').put(mine, 'mine') }
let filed: Set<string> | null = null, line: Promise<unknown> = Promise.resolve()
/** Writes one after the other. A photo's file is written once; files of photos that are gone are deleted. */
export function keep(k: Kept, files: Map<string, File>, mine: Mine[]): Promise<void> {
  const job = line.catch(() => {}).then(async () => {
    const d = await open()
    filed ??= new Set((await ask(d.transaction('files').objectStore('files').getAllKeys())) as string[])
    const t = d.transaction(['state', 'files'], 'readwrite'), f = t.objectStore('files'), added: string[] = [], gone = [...filed].filter((id) => !files.has(id))
    for (const [id, file] of files) if (!filed.has(id)) { f.put(file, id); added.push(id) }
    gone.forEach((id) => f.delete(id))
    t.objectStore('state').put(k, 'now'); t.objectStore('state').put(mine, 'mine')
    await new Promise<void>((yes, no) => { t.oncomplete = () => yes(); t.onerror = t.onabort = () => no(t.error ?? new Error('not saved')) })
    added.forEach((id) => filed!.add(id)); gone.forEach((id) => filed!.delete(id))
  })
  line = job
  return job
}
