import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Segments } from './chrome'
import { run } from './engineClient'
import { developRaf, sizeInExif } from './raw'
import { RECIPES, recipeConfig, SIMS } from './recipeData'
import type { Config, Measured, Photo } from './types'

type Loaded = { width: number; height: number; measured: Measured; blob: Blob }
type State = { status: 'idle' | 'working' | 'ready' | 'failed'; on: boolean; text: string }
type Edits = Record<string, Config>
const IDLE: State = { status: 'idle', on: false, text: '' }

/** A recipe skips its film simulation when the picture already has it baked in. That is true for the camera JPEG and never for the RAW. */
export const refilm = (edits: Edits, from: string | null, to: string | null): Edits => from === to ? edits : Object.fromEntries(Object.entries(edits).map(([k, c]) => {
  const r = k.startsWith('r:') && [...RECIPES, ...SIMS].find((x) => 'r:' + x.name === k)
  return [k, r && c.film === recipeConfig(r, from).film ? { ...c, film: recipeConfig(r, to).film } : c]
}))

/** Opens the sensor data of a RAF behind the camera JPEG that is already on screen, and switches between the two. */
export function useRaw(setPhoto: Dispatch<SetStateAction<Photo | null>>, setEdits: (f: (e: Edits) => Edits) => void) {
  const [state, setState] = useState<State>(IDLE)
  const working = useRef(false)
  const job = useRef<{ id: string; stop: () => void; jpeg: Photo } | null>(null)

  const show = useCallback((id: string, r: Loaded, on: boolean) => {
    const j = job.current
    if (j?.id !== id) return
    const film = on ? null : j.jpeg.film, segment = on ? sizeInExif(j.jpeg.segment, r.width, r.height) : j.jpeg.segment, url = URL.createObjectURL(r.blob)
    setPhoto((p) => { if (p?.id !== id) return p; const old = p.url; setTimeout(() => URL.revokeObjectURL(old), 2000); return { ...p, ...r, film, segment, url } })
    setEdits((e) => refilm(e, on ? j.jpeg.film : null, film))
    setState({ status: 'ready', on, text: '' })
  }, [setPhoto, setEdits])

  const stop = useCallback(() => { job.current?.stop(); job.current = null; working.current = false; setState(IDLE) }, [])
  /** Drops a RAW still being developed, before the engine opens another photo. A finished one stays until that photo has opened. */
  const cancel = useCallback(() => { if (working.current) stop() }, [stop])
  const start = useCallback(async (file: Blob, jpeg: Blob, photo: Photo, developed = false, on = true) => {
    stop()
    if (developed) {
      job.current = { id: photo.id, stop: () => {}, jpeg: photo }
      if (!on) return setState({ status: 'ready', on: false, text: '' })
      try { return show(photo.id, await run<Loaded>('source', { raw: true }), true) } catch { /* developed again below */ }
    }
    const id = photo.id, task = developRaf(file, jpeg, (text) => { if (job.current?.id === id) setState({ status: 'working', on: false, text }) })
    job.current = { id, stop: task.stop, jpeg: photo }
    working.current = true
    try {
      const { data, width, height } = await task.done
      if (job.current?.id !== id) return
      const r = await run<Loaded>('raw', { data, width, height }, [data.buffer])
      show(id, on ? r : await run<Loaded>('source', { raw: false }), on)
    } catch (e) { if (job.current?.id === id) setState({ status: 'failed', on: false, text: `The RAW could not be developed: ${(e as Error).message}. You are editing the camera JPEG instead.` }) } finally { if (job.current?.id === id) working.current = false }
  }, [show, stop])
  const choose = useCallback(async (on: boolean) => {
    const id = job.current?.id
    if (id) try { show(id, await run<Loaded>('source', { raw: on }), on) } catch (e) { setState((s) => ({ ...s, text: (e as Error).message })) }
  }, [show])
  return { state, start, stop, cancel, choose }
}

/** RAW or camera JPEG, with progress while the RAW is developed. Shows nothing for other files. */
export default function RawSwitch({ raw: { state, choose } }: { raw: ReturnType<typeof useRaw> }) {
  if (state.status === 'idle') return null
  if (state.status === 'failed') return <p role="status" className="px-1 py-1 text-pop">{state.text}</p>
  if (state.status === 'working') return <p role="status" className="flex items-center gap-2 px-1 py-1 text-dim"><span className="size-2 shrink-0 animate-pulse rounded-full bg-powder" />{state.text} You can edit the camera JPEG meanwhile.</p>
  return (
    <div className="-mx-2 flex items-center gap-2">
      <Segments label="Picture source" value={state.on ? 'raw' : 'jpeg'} options={[['raw', 'RAW'], ['jpeg', 'Camera JPEG']]} onChange={(v) => (v === 'raw') !== state.on && choose(v === 'raw')} />
      {state.text && <span role="status" className="text-pop">{state.text}</span>}
    </div>
  )
}
