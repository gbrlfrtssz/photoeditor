/* Page side of RAW developing: loads the decoder only when a RAF is opened, runs it in its own worker and hands the result to the photo engine. */
import RawWorker from './rawWorker?worker&inline'

export interface Scene { data: Uint16Array; width: number; height: number; gain: number; clip: number }
declare global { interface Window { __librawWasm?: string } }

const isWasm = (b: ArrayBuffer) => b.byteLength > 1e5 && new Uint32Array(b.slice(0, 4))[0] === 0x6d736100
let decoder: Promise<ArrayBuffer> | null = null
/** libraw.wasm next to the page; where that cannot be read, the same bytes as text in libraw.wasm.js. */
function loadDecoder() {
  decoder ??= (async () => {
    try { const r = await fetch('./libraw.wasm'), b = await r.arrayBuffer(); if (r.ok && isWasm(b)) return b } catch { /* the script below also works where fetch is not allowed */ }
    await new Promise<void>((yes, no) => { const s = document.createElement('script'); s.src = './libraw.wasm.js'; s.onload = () => yes(); s.onerror = () => no(new Error('the RAW decoder did not load')); document.head.append(s) })
    const b = Uint8Array.from(atob(window.__librawWasm ?? ''), (c) => c.charCodeAt(0)).buffer
    delete window.__librawWasm
    if (!isWasm(b)) throw new Error('the RAW decoder did not load')
    return b
  })()
  decoder.catch(() => { decoder = null })
  return decoder
}

export function developRaf(file: Blob, jpeg: Blob, onStep: (s: string) => void) {
  let worker: Worker | null = null, stopped = false
  const done = (async () => {
    onStep('Loading the RAW decoder…')
    const wasm = await loadDecoder()
    if (stopped) throw new Error('stopped')
    return new Promise<Scene>((yes, no) => {
      const w = (worker = new RawWorker())
      w.onmessage = (e) => { if (e.data.step) onStep(e.data.step); else { w.terminate(); if (e.data.ok) yes(e.data.ok); else no(new Error(e.data.error)) } }
      w.onerror = (e) => { e.preventDefault(); w.terminate(); no(new Error('the RAW decoder stopped, probably for lack of memory')) }
      w.postMessage({ file, jpeg, wasm })
    })
  })()
  return { done, stop: () => { stopped = true; worker?.terminate() } }
}

/** The camera data kept for the export says how large the camera JPEG was. This writes the RAW size instead. */
export function sizeInExif(segment: Uint8Array | null, width: number, height: number) {
  if (!segment) return null
  const s = segment.slice(), d = new DataView(s.buffer), T = 10
  try {
    const le = d.getUint16(T) === 0x4949, walk = (at: number) => {
      for (let i = 0, n = d.getUint16(T + at, le); i < n; i++) {
        const e = T + at + 2 + i * 12, tag = d.getUint16(e, le), v = tag === 0xa002 || tag === 0x100 ? width : tag === 0xa003 || tag === 0x101 ? height : 0
        if (tag === 0x8769) walk(d.getUint32(e + 8, le))
        if (v) { if (d.getUint16(e + 2, le) === 3) d.setUint16(e + 8, v, le); else d.setUint32(e + 8, v, le) }
      }
    }
    walk(d.getUint32(T + 4, le))
    return s
  } catch { return segment }
}
