/* The small networks this page brings along: depth, background fill, and object selection. Each loads the first time it is needed. */
type Name = 'depth' | 'fill' | 'see' | 'cut'
const FILES: Record<Name, string[]> = { depth: ['motion/model1', 'motion/model2'], fill: ['ai/fill'], see: ['ai/see'], cut: ['ai/cut'] }
export const packs = () => ((self as unknown as { packs?: Record<string, string> }).packs ??= {})
export const script = (src: string) => new Promise<void>((yes, no) => { const s = document.createElement('script'); s.src = src; s.onload = () => { s.remove(); yes() }; s.onerror = () => { s.remove(); no(new Error('An AI model could not be loaded. Reload the page and try again.')) }; document.head.append(s) })
export async function unpack(files: string[]) {
  for (const f of files) await script(`${f}.js`)
  const text = files.map((f) => { const k = f.split('/')[1], v = packs()[k]; delete packs()[k]; return v }).join(''), out: BlobPart[] = [], n = 1 << 20
  for (let i = 0; i < text.length; i += n) { const s = atob(text.slice(i, i + n)), u = new Uint8Array(s.length); for (let j = 0; j < s.length; j++) u[j] = s.charCodeAt(j); out.push(u); if ((i / n) % 4 === 3) await new Promise((r) => setTimeout(r)) }
  return new Response(new Blob(out).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
export const say = (e: string) => /wasm|WebAssembly|unsafe-eval/i.test(e) ? 'This view does not allow the AI models to run. Try the page in Chrome or Edge.' : 'An AI model stopped before it finished. Try again.'

let worker: Promise<(m: object, t: Transferable[]) => Promise<Float32Array[]>> | null = null
const start = () => (worker ??= (async () => {
  await script('ai/worker.js')
  const w = new Worker(URL.createObjectURL(new Blob([packs().nets], { type: 'text/javascript' }))), waiting = new Map<number, [(v: Float32Array[]) => void, (e: Error) => void]>()
  delete packs().nets
  let n = 0
  w.onmessage = ({ data }) => { const p = waiting.get(data.id); waiting.delete(data.id); if (data.error) p?.[1](new Error(say(data.error))); else p?.[0](data.out ?? []) }
  w.onerror = () => { waiting.forEach((p) => p[1](new Error(say('')))); waiting.clear() }
  const send = (m: object, t: Transferable[]) => new Promise<Float32Array[]>((yes, no) => { waiting.set(++n, [yes, no]); w.postMessage({ ...m, id: n }, t) })
  const wasm = await unpack(['motion/runtime1'])
  await send({ wasm }, [wasm])
  return send
})().catch((e) => { worker = null; throw e }))

const loaded = new Map<Name, Promise<unknown>>()
export const isLoaded = (n: Name) => loaded.has(n)
export function load(name: Name): Promise<unknown> {
  let p = loaded.get(name)
  if (!p) { p = (async () => { const send = await start(), model = await unpack(FILES[name]); await send({ name, model }, [model]) })().catch((e) => { loaded.delete(name); throw e }); loaded.set(name, p) }
  return p
}
/** Feeds are [values, shape]. The key '0' means the network's first input. */
export async function infer(name: Name, feeds: Record<string, [Float32Array, number[]]>): Promise<Float32Array[]> {
  await load(name)
  return (await start())({ name, feeds }, [])
}
