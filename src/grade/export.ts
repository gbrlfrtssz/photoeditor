/* The finished video: every frame goes through the same Grader as the preview, at the video's own size. Mediabunny (MPL-2.0) reads and writes the file and carries the sound over untouched where it can. */
import { registerAacEncoder } from '@mediabunny/aac-encoder'
import { ALL_FORMATS, BlobSource, BufferTarget, canEncodeAudio, canEncodeVideo, Conversion, Input, Mp4OutputFormat, Output, Quality, type VideoCodec } from 'mediabunny'
import type { Config } from '../types'
import { Grader } from './gpu'

const even = (v: number) => Math.max(2, Math.round(v / 2) * 2)
let aac = false
export interface Made { blob: Blob; width: number; height: number; notes: string[] }
export async function gradeVideo(file: Blob, config: Config, onStep: (part: number) => void, signal: AbortSignal): Promise<Made> {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot make video files. Open the page in Chrome or Edge on a computer.')
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS }), notes: string[] = []
  let grader: Grader | null = null
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) throw new Error('This browser plays the video but cannot export it. Convert it to MP4 with H.264 first, or use Chrome or Edge on a computer.')
    const W = await track.getDisplayWidth(), H = await track.getDisplayHeight(), stats = await track.computePacketStats(400), fps = Math.min(120, Math.max(10, stats.averagePacketRate || 30))
    // A second round of compression costs quality, so the new file gets more room than the first one had, and never less than a good H.264 needs.
    const room = (w: number, h: number) => Math.round(Math.min(120e6, Math.max((stats.averageBitrate || 0) * 1.3 * ((w * h) / (W * H)), w * h * fps * 0.13)))
    let w = even(W), h = even(H), codec: VideoCodec | null = null
    const find = async () => { for (const c of ['avc', 'hevc', 'av1', 'vp9'] as const) if (await canEncodeVideo(c, { width: w, height: h, quality: new Quality({ bitrate: room(w, h) }) }).catch(() => false)) return c; return null }
    codec = await find()
    if (!codec && Math.max(w, h) > 1920) { const k = 1920 / Math.max(W, H); w = even(W * k); h = even(H * k); codec = await find(); if (codec) notes.push(`This device cannot write ${W} × ${H}, so the file is ${w} × ${h}.`) }
    if (!codec) throw new Error('This browser cannot make MP4 video. Open the page in Chrome or Edge on a computer.')
    if (!aac && !(await canEncodeAudio('aac'))) { registerAacEncoder(); aac = true }
    const g = (grader = new Grader(new OffscreenCanvas(w, h)))
    await g.ready(config)
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
    const job = await Conversion.init({ input, output, tracks: 'primary', showWarnings: false, video: { codec, quality: new Quality({ bitrate: room(w, h) }), keyFrameInterval: 2, forceTranscode: true, allowTransformationMetadata: false, processedWidth: w, processedHeight: h,
      process: (s) => { g.draw(s.toCanvasImageSource(), s.displayWidth, s.displayHeight, w, h, s.timestamp); return g.canvas as OffscreenCanvas } } })
    if (!job.isValid || job.discardedTracks.some((d) => d.track.type === 'video')) throw new Error('This video cannot be exported in this browser. Convert it to MP4 with H.264 first.')
    if (job.discardedTracks.some((d) => d.track.type === 'audio')) notes.push('The sound of this file could not be carried over.')
    job.onProgress = (p) => onStep(p)
    const stop = () => { job.cancel().catch(() => {}) }
    signal.addEventListener('abort', stop, { once: true })
    if (signal.aborted) stop()
    try { await job.execute() } catch (e) { if (signal.aborted) throw new DOMException('Stopped', 'AbortError'); throw e } finally { signal.removeEventListener('abort', stop) }
    return { blob: new Blob([(output.target as BufferTarget).buffer!], { type: 'video/mp4' }), width: w, height: h, notes }
  } finally { grader?.free(); input.dispose() }
}
