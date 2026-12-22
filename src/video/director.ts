/* Claude as the editor: it looks at everything once and returns an edit plan. The page checks the plan and builds it. */
import { ask, list, num, pick, str, strs } from '../claude'
import { contactSheet } from './media'
import { ANIMS, ENTERS, FITS, MOTIONS, newShot, newWords, PLACES, starts, STYLES, toLength, type Media, type Shot, type Words } from './model'

export type Topic = 'photos' | 'technique' | 'idea' | 'tip'
export const TOPICS: [Topic, string][] = [['photos', 'My photos'], ['technique', 'Technique'], ['idea', 'Idea'], ['tip', 'Tip']]
const ABOUT: Record<Topic, string> = {
  photos: 'A montage of their photos. Few words: an opening line, perhaps one or two more. The pictures carry it.',
  technique: 'Explains how one or more of these photos were made: light, composition, camera settings. Short lines, one thought each. Use only camera settings listed below; never invent settings.',
  idea: 'Gives viewers an idea of something to go and photograph, shown with these pictures.',
  tip: 'Teaches one useful photography tip in a few short lines, shown with these pictures. The tip must be correct and visible in the pictures.' }
export interface Scene { prompt: string; seconds: number; before: string }
export interface Plan { shots: Shot[]; words: Words[]; caption: string; tags: string[]; scenes: Scene[]; music: string; why: string }
/** Added to every prompt for a generated scene. He never wants to be seen in one. */
export const UNSEEN = 'First-person view at eye level, filmed while walking. The person filming never appears: no face, hands, body, shadow or reflection. Vertical 9:16, natural movement, realistic light, no text or logos.'

export async function direct(media: Media[], topic: Topic, brief: string, seconds: number, bpm: number): Promise<Plan> {
  const goal = Math.max(8, Math.round((seconds * bpm) / 60 / 4) * 4)
  const r = await ask(`You edit short vertical reels for a photographer's Instagram. The attached contact sheet shows the ${media.length} pictures and clips you have, each with its number. Plan the reel.

What they want (their words): ${JSON.stringify(brief.slice(0, 1200) || 'A reel that shows these photos well.')}
Kind of reel: ${ABOUT[topic]}
Length: ${goal} beats at ${Math.round(bpm)} beats a minute, about ${seconds} seconds. The beats of all shots must add up to ${goal}.
Files: ${JSON.stringify(media.map((m, i) => ({ n: i + 1, kind: m.kind, shape: m.width > m.height * 1.05 ? 'landscape' : m.width < m.height * 0.95 ? 'portrait' : 'square', ...(m.kind === 'clip' ? { seconds: Math.round(m.duration) } : {}), ...(m.facts ? { camera: m.facts.slice(0, 260) } : {}) })))}

shots, in playing order:
- n: file number. beats: whole number, 1 to 8. Vary it: hold strong pictures, cut quickly through a run of similar ones. Open with the picture most likely to stop someone scrolling. If they say how it should open or in which order, follow that. Use every file unless there are too many; repeat a picture only with a clearly different crop.
  A clip cannot run longer than its seconds.
- fit: fill crops to the tall frame; blur or print shows the whole picture. Use fill where the subject survives the crop, blur or print for wide pictures that need their full width. Do not mix blur and print.
- x, y: where the subject is, 0-100 of the picture's width and height. This decides the crop, so look carefully. zoom: 1 to 2.
- motion: ${MOTIONS.map((m) => m[0]).join(', ')}. enter: ${ENTERS.map((m) => m[0]).join(', ')}. Mostly cut; use the others as accents, at most one in four.
words: lines on screen. text: at most 8 words each, in the language of their quoted text, otherwise in English. If they give exact text, use it exactly. shot: index in shots where it appears, from 0. shots: how many shots it stays. style: ${STYLES.map((m) => m[0]).join(', ')}, the same for all lines. anim: ${ANIMS.map((m) => m[0]).join(', ')}. place: ${PLACES.map((m) => m[0]).join(', ')}, away from the subject. Leave 3 beats or more for each line to be read. Lines never overlap in time.
scenes: 0 to 3 generated clips that would lift the reel and that they can make in an AI video tool, only if the reel gains from it or they ask for one. prompt: in English, one place, one action, light, time of day. Nobody in it may be the photographer. seconds: 3 to 6. before: the index in shots it goes in front of. The reel must also work without them.
caption: the Instagram post text, natural and short, in the language of the reel. No invented facts about places, dates or gear. tags: 3 to 6 hashtags without #. music: one sentence on what kind of track suits it. why: two sentences on your choices.

Reply with only this JSON object:
{"shots":[{"n":1,"beats":4,"motion":"in","enter":"cut","fit":"fill","x":50,"y":50,"zoom":1}],"words":[{"text":"","shot":0,"shots":2,"style":"serif","anim":"beat","place":"middle"}],"scenes":[{"prompt":"","seconds":4,"before":0}],"caption":"","tags":[""],"music":"","why":""}`, { images: [await contactSheet(media)], cache: false })
  const id = <T extends string>(o: [T, string][]) => o.map((v) => v[0])
  let shots = list(r.shots).flatMap((s) => {
    const m = media[Math.round(num(s?.n, 0, 999, 0)) - 1]
    return m ? [newShot(m, { beats: Math.round(num(s.beats, 1, 16, 2)), motion: m.kind === 'clip' ? 'still' : pick(s.motion, id(MOTIONS), 'in'), enter: pick(s.enter, id(ENTERS), 'cut'), fit: pick(s.fit, id(FITS), 'fill'), x: num(s.x, 0, 100, 50) / 100, y: num(s.y, 0, 100, 50) / 100, zoom: num(s.zoom, 1, 2, 1) })] : []
  })
  if (!shots.length) throw new Error('Claude gave an incomplete plan. Try again.')
  shots = toLength(shots, goal)
  const at = starts({ shots } as never), end = at[at.length - 1]
  let free = 0
  const words = list(r.words).slice(0, 12).flatMap((w) => {
    const text = str(w?.text), a = Math.round(num(w?.shot, 0, shots.length - 1, 0)), b = Math.min(shots.length, a + Math.round(num(w?.shots, 1, 99, 2))), from = Math.max(free, at[a]), to = Math.min(end, Math.max(at[b], from + 3))
    if (!text || to - from < 2) return []
    free = to
    return [newWords({ text: text.slice(0, 120), at: from, beats: to - from, style: pick(w.style, id(STYLES), 'serif'), anim: pick(w.anim, id(ANIMS), 'beat'), place: pick(w.place, id(PLACES), 'middle') })]
  })
  return { shots, words, caption: str(r.caption), tags: strs(r.tags, 8).map((t) => t.replace(/[#\s]/g, '')), music: str(r.music), why: str(r.why),
    scenes: list(r.scenes).slice(0, 3).map((s) => ({ prompt: str(s?.prompt), seconds: num(s?.seconds, 2, 10, 4), before: shots[Math.round(num(s?.before, 0, shots.length - 1, 0))].id })).filter((s) => s.prompt) }
}
