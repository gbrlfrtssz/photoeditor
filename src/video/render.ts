/* Turns the reel into an MP4 on the viewer's own computer. Mediabunny (MPL-2.0) writes the file; the browser's encoder does the picture. */
import { registerAacEncoder } from '@mediabunny/aac-encoder'
import { ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, canEncodeAudio, canEncodeVideo, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output } from 'mediabunny'
import { draw, loadFonts, tail, type Frame } from './draw'
import { grid, starts, type Media, type Music, type Reel, type Shot } from './model'
import { isHeard, loadSound, play } from './sound'

export const FPS = 30, WIDTH = 1080, HEIGHT = 1920
let aac = false
export async function makeVideo(reel: Reel, media: Media[], music: Music | null, withMusic: boolean, onStep: (part: number) => void, signal: AbortSignal): Promise<Blob> {
  if (typeof VideoEncoder === 'undefined' || !(await canEncodeVideo('avc', { width: WIDTH, height: HEIGHT, bitrate: 12e6 }))) throw new Error('This browser cannot make MP4 video. Open the page in Chrome or Edge on a computer.')
  await loadFonts()
  const g = grid(reel, music), at = starts(reel), dur = g.time(at[at.length - 1]), frames = Math.max(1, Math.round(dur * FPS)), sound = (withMusic && !!music && reel.volume > 0) || isHeard(reel, media)
  if (sound && !aac && !(await canEncodeAudio('aac'))) { registerAacEncoder(); aac = true }
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT), c = canvas.getContext('2d', { alpha: false })!
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  const picture = new CanvasSource(canvas, { codec: 'avc', bitrate: 12e6, keyFrameInterval: 1 }), audio = sound ? new AudioBufferSource({ codec: 'aac', bitrate: 192e3 }) : null
  out.addVideoTrack(picture, { frameRate: FPS }); if (audio) out.addAudioTrack(audio)

  // Photos and clips are opened when their shot comes up and closed when it is over.
  type Open = { still: ImageBitmap | null; input: Input | null; run: AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas } | null> | null; now: Frame }
  const opened = new Map<string, Open>(), byId = new Map(media.map((m) => [m.id, m]))
  const open = async (i: number) => {
    const s = reel.shots[i], m = byId.get(s.media)!, a = g.time(at[i]), z = g.time(at[i + 1]) + (reel.shots[i + 1] ? tail(reel.shots[i + 1], g.time(at[i + 2]) - g.time(at[i + 1])) : 0)
    if (m.kind === 'photo') { const b = await createImageBitmap(m.looked ?? m.file); opened.set(s.id, { still: b, input: null, run: null, now: { image: b, width: b.width, height: b.height } }); return }
    const input = new Input({ source: new BlobSource(m.file), formats: ALL_FORMATS }), track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) throw new Error(`The clip ${m.name} cannot be read for export in this browser. Convert it to MP4 with H.264, or remove it.`)
    const first = await track.getFirstTimestamp(), last = (await track.computeDuration()) - 0.04, k = Math.min(1, 1920 / Math.min(m.width, m.height)), stamps: number[] = []
    for (let f = Math.ceil(a * FPS - 1e-6); f / FPS < z + 1 / FPS; f++) stamps.push(Math.max(first, Math.min(last, first + s.from + f / FPS - a)))
    const sink = new CanvasSink(track, k < 1 ? { width: Math.round(m.width * k), height: Math.round(m.height * k), fit: 'fill' } : {})
    opened.set(s.id, { still: null, input, run: sink.canvasesAtTimestamps(stamps), now: null })
  }
  const close = (id: string) => { const o = opened.get(id); if (!o) return; o.still?.close(); o.run?.return(undefined).catch(() => {}); o.input?.dispose(); opened.delete(id) }
  try {
    await out.start()
    if (audio) {
      const mix = new OfflineAudioContext(2, Math.ceil((frames / FPS) * 48000), 48000)
      play(mix, reel, withMusic ? music : null, g, await loadSound(reel, media), frames / FPS, 0, 0)
      await audio.add(await mix.startRendering()); audio.close()
    }
    let i = -1
    for (let f = 0; f < frames; f++) {
      if (signal.aborted) throw new DOMException('Stopped', 'AbortError')
      const t = f / FPS, b = g.beat(t + 1e-4)
      while (i < 0 || (i < reel.shots.length - 1 && b >= at[i + 1])) { i++; await open(i); if (i > 1) close(reel.shots[i - 2].id) }
      for (const s of [reel.shots[i], reel.shots[i - 1]] as (Shot | undefined)[]) {
        const o = s && opened.get(s.id)
        if (!o?.run) continue
        const r = await o.run.next(), k = !r.done && r.value?.canvas
        if (k) o.now = { image: k, width: k.width, height: k.height }
      }
      draw(c, WIDTH, HEIGHT, reel, g, t, (s) => opened.get(s.id)?.now ?? null, (s) => byId.get(s.media)?.kind === 'clip')
      await picture.add(t, 1 / FPS)
      if (f % 5 === 0) { onStep(f / frames); await new Promise((r) => setTimeout(r)) }
    }
    picture.close()
    await out.finalize()
    return new Blob([(out.target as BufferTarget).buffer!], { type: 'video/mp4' })
  } catch (e) { await out.cancel().catch(() => {}); throw e } finally { [...opened.keys()].forEach(close) }
}
