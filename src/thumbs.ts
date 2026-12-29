import { run } from './engineClient'
import type { Config } from './types'

/** Small pictures of each look on the open photo, shared by the strip and the gallery. One at a time, and never in front of a slider. */
export const engine = { drawing: false }
let owner = '', chain: Promise<unknown> = Promise.resolve()
const cache = new Map<string, Promise<string>>()

/** Pictures that are not the open photo, such as a frame of a video, bring their own way to make and keep these. */
export const makers = new Map<string, (key: string, config: () => Config) => Promise<string>>()

export function thumb(photo: string, key: string, config: () => Config): Promise<string> {
  const own = makers.get(photo)
  if (own) return own(key, config)
  if (photo !== owner) { cache.forEach((p) => p.then(URL.revokeObjectURL, () => {})); cache.clear(); owner = photo }
  const hit = cache.get(key)
  if (hit) return hit
  const made = chain.then(async () => {
    while (engine.drawing) await new Promise((r) => setTimeout(r, 40))
    if (photo !== owner) throw new Error('gone')
    return URL.createObjectURL(await run<Blob>('thumb', { config: config() }))
  })
  chain = made.catch(() => cache.get(key) === made && cache.delete(key))
  cache.set(key, made)
  return made
}
