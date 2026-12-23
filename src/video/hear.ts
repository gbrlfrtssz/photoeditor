/* Turns the speech of a clip into words with their times. Everything happens on this computer. */
import { packs, say, script, unpack } from '../ai/net'
import type { Media, Said } from './model'

let ready: Promise<Worker> | null = null
/** The network is large, so it is loaded once and let go a while after the last clip. */
let rest = 0
const start = (tell: (t: string) => void) => {
  clearTimeout(rest)
  return (ready ??= (async () => {
    tell('Loading the model that listens (75 MB, once per visit)…')
    await script('ai/hearing.js')
    const w = new Worker(URL.createObjectURL(new Blob([packs().hearing], { type: 'text/javascript' })))
    delete packs().hearing
    const [wasm, enc, dec, table] = [await unpack(['motion/runtime1']), await unpack(['ai/hear1']), await unpack(['ai/hear2', 'ai/hear3']), await unpack(['ai/hear4'])]
    await new Promise<void>((yes, no) => { w.onmessage = ({ data }) => (data.error ? no(new Error(say(data.error))) : yes()); w.onerror = () => no(new Error(say(''))); w.postMessage({ wasm, enc, dec, table }, [wasm, enc, dec, table]) })
    return w
  })().catch((e) => { ready = null; throw e }))
}
export async function listen(m: Media, lang: string, tell: (t: string) => void): Promise<{ words: Said[]; lang: string }> {
  tell('Getting the sound of the clip…')
  let sound: Float32Array
  try { const b = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await m.file.arrayBuffer()); sound = b.getChannelData(0).slice(); for (let c = 1; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < sound.length; i++) sound[i] += d[i] } } catch { throw new Error(`No sound was found in ${m.name}.`) }
  const w = await start(tell)
  tell('Listening…')
  try {
    return await new Promise((yes, no) => { w.onmessage = ({ data }) => { if (data.error) no(new Error(say(data.error))); else if (data.done) yes(data.done); else if (data.part) tell(`Listening, ${Math.round(data.part * 100)}%…`) }; w.onerror = () => no(new Error(say(''))); w.postMessage({ sound, lang }, [sound.buffer]) })
  } finally { rest = window.setTimeout(() => { w.terminate(); ready = null }, 90_000) }
}
