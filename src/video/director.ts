/* Claude as the editor: it looks at everything once and returns an edit plan. The page checks the plan and builds it. */
import { ask, list, num, pick, str, strs } from '../claude'
import { contactSheet } from './media'
import { RECIPES, SIMS } from '../recipeData'
import { ANIMS, ENTERS, FITS, grid, MOTIONS, newShot, newWords, PLACES, starts, STYLES, type Anim, type Grid, type Media, type Music, type Place, type Reel, type Shot, type Style, type Words } from './model'
import { KITS, respace } from './music'
import type { Cut, RefVideo } from './reference'

export type Topic = 'technique' | 'idea' | 'tip'
export const TOPICS: [Topic, string][] = [['technique', 'Technique'], ['idea', 'Idea'], ['tip', 'Tip']]
export interface Brief { technique: string; idea: string; feedback: string }
export interface Scene { prompt: string; seconds: number; before: string }
/** Lengths are in seconds here; they become beats once the track is known. Words point at shots. */
export interface PlanWords { text: string; shot: number; shots: number; style: Style; anim: Anim; place: Place }
export interface Plan { shots: Shot[]; secs: number[]; words: PlanWords[]; track: string; from: number | null; look: string | null; pulse: boolean | null; animate: boolean; caption: string; tags: string[]; scenes: Scene[]; music: string; why: string }
/** Added to every prompt for a generated scene. He never wants to be seen in one. */
export const UNSEEN = 'First-person view at eye level, filmed while walking. The person filming never appears: no face, hands, body, shadow or reflection. Vertical 9:16, natural movement, realistic light, no text or logos.'

const id = <T extends string>(o: [T, string][]) => o.map((v) => v[0])
const files = (media: Media[]) => JSON.stringify(media.map((m, i) => ({ n: i + 1, kind: m.kind, shape: m.width > m.height * 1.05 ? 'landscape' : m.width < m.height * 0.95 ? 'portrait' : 'square', ...(m.kind === 'clip' ? { seconds: Math.round(m.duration * 10) / 10 } : {}), ...(m.facts ? { camera: m.facts.slice(0, 260) } : {}) })))

/** `seconds` is 0 when the instructions, or the reference, decide the length. */
export async function direct(media: Media[], brief: Brief, seconds: number, music: Music | null, ref: { video: RefVideo; shots: Cut[] } | null): Promise<Plan> {
  const own = music && !music.built, r = await ask(`You edit short vertical reels for a photographer's Instagram. The first contact sheet shows the ${media.length} pictures and clips you have, each with its number.${ref ? ' The second one shows a reference reel, shot by shot, whose editing they want copied with their own pictures.' : ''} Plan the reel.

TECHNICAL INSTRUCTIONS, in their words. Follow them exactly, above everything else below, including seconds per photo, order, rhythm, transitions, text and look: ${JSON.stringify(brief.technique.slice(0, 2500) || 'none given')}
IDEA AND FEELING, in their words. Let it decide the choice of pictures, the pace and the tone of the words: ${JSON.stringify(brief.idea.slice(0, 2500) || 'none given: show these photos well')}
${brief.feedback ? `FEEDBACK they accepted on the previous version. Carry it out: ${JSON.stringify(brief.feedback.slice(0, 3000))}\n` : ''}Length: ${seconds ? `${seconds} seconds in total` : 'what their instructions say; otherwise 12 to 20 seconds, whatever suits the number of pictures. Never over 60'}.
Music: ${own ? `their own track, ${JSON.stringify(music.name)}, ${Math.round(music.bpm)} beats a minute, ${Math.round(music.buffer.duration)} seconds long` : `none loaded. Choose one of these plain tracks by name in "track": ${KITS.map((k) => `${k.name} (${k.about}, ${k.bpm} beats a minute)`).join('; ')}. If they name a song, choose the closest and say in "why" that they can load the song's file in the Music tab`}. Every cut is moved to the nearest beat afterwards.
Files: ${files(media)}
${ref ? `
REFERENCE, measured: ${JSON.stringify(ref.shots.map((c, i) => ({ i, seconds: Math.round(c.secs * 100) / 100, motion: c.motion, enter: c.enter })))}
How it reads: ${JSON.stringify(ref.video.reading ?? 'see the sheet')}
Return exactly ${ref.shots.length} shots, one for each of these, in the same order. Its lengths, motion and transitions are copied for you, so your job is to choose, for each place, the picture of theirs that plays the same part (opening, detail, wide view, person, ending), its crop, and words that work the same way as the reference's. Never copy the reference's own lines, names or logos.
` : ''}
shots, in playing order:
- n: file number. seconds: 0.3 to 8. Unless told otherwise vary it: hold strong pictures, cut quickly through a run of similar ones. Open with the picture most likely to stop someone scrolling. Use every file unless there are too many; repeat a picture only with a clearly different crop. A clip cannot run longer than its seconds.
- fit: fill crops to the tall frame; blur or print shows the whole picture. Use fill where the subject survives the crop, blur or print for wide pictures that need their full width. Do not mix blur and print.
- x, y: where the subject is, 0-100 of the picture's width and height. This decides the crop, so look carefully. zoom: 1 to 2.
- motion: ${id(MOTIONS).join(', ')}. enter: ${id(ENTERS).join(', ')}. Mostly cut; use the others as accents, at most one in four, unless they ask for more.
words: lines on screen. text: at most 8 words each, in the language of their quoted text, otherwise in English. If they give exact text, use it exactly. If they want no text, return none. If they ask for something technical about the photos, use only the camera settings listed above and never invent any. shot: index in shots where it appears, from 0. shots: how many shots it stays, at least 1.5 seconds. style: ${id(STYLES).join(', ')}, the same for all lines. anim: ${id(ANIMS).join(', ')}. place: ${id(PLACES).join(', ')}, away from the subject. Lines never overlap in time.
music_start: the second of their own track to start at, only if they say so, otherwise null. look: the name of a film recipe only if they ask for one, exactly one of ${JSON.stringify([...RECIPES, ...SIMS].map((x) => x.name))}, otherwise null. pulse: true or false if they say whether pictures should bump on the beat, otherwise null. animate: true only if they ask for photos that move by themselves, in 3D or like filmed video, otherwise false.
scenes: 0 to 3 generated clips that would lift the reel and that they can make in an AI video tool, only if the reel gains from it or they ask for one. prompt: in English, one place, one action, light, time of day. Nobody in it may be the photographer. seconds: 3 to 6. before: the index in shots it goes in front of. The reel must also work without them.
caption: the Instagram post text, natural and short, in the language of the reel. No invented facts about places, dates or gear. tags: 3 to 6 hashtags without #. music: one sentence on what kind of track suits it. why: two or three sentences on your choices, in the language they wrote in, saying plainly if some instruction could not be followed and why.

Reply with only this JSON object:
{"shots":[{"n":1,"seconds":1.5,"motion":"in","enter":"cut","fit":"fill","x":50,"y":50,"zoom":1}],"words":[{"text":"","shot":0,"shots":2,"style":"serif","anim":"beat","place":"middle"}],"track":"","music_start":null,"look":null,"pulse":null,"animate":false,"scenes":[{"prompt":"","seconds":4,"before":0}],"caption":"","tags":[""],"music":"","why":""}`, { images: ref ? [await contactSheet(media), ref.video.sheet] : [await contactSheet(media)], cache: false })
  let shots = list(r.shots).slice(0, 120).flatMap((s) => {
    const m = media[Math.round(num(s?.n, 0, 999, 0)) - 1]
    return m ? [{ secs: num(s.seconds, 0.2, 20, 1.5), shot: newShot(m, { motion: m.kind === 'clip' ? 'still' : pick(s.motion, id(MOTIONS), 'in'), enter: pick(s.enter, id(ENTERS), 'cut'), fit: pick(s.fit, id(FITS), 'fill'), x: num(s.x, 0, 100, 50) / 100, y: num(s.y, 0, 100, 50) / 100, zoom: num(s.zoom, 1, 2, 1) }) }] : []
  })
  if (!shots.length) throw new Error('Claude gave an incomplete plan. Try again.')
  if (ref) shots = follow(ref.shots, shots.map((s) => s.shot))
  else { const sum = shots.reduce((n, s) => n + s.secs, 0), k = seconds ? seconds / sum : Math.min(1, 60 / sum); shots.forEach((s) => { s.secs *= k }) }
  const words = list(r.words).slice(0, 20).flatMap((w) => { const text = str(w?.text); return text ? [{ text: text.slice(0, 120), shot: Math.round(num(w.shot, 0, shots.length - 1, 0)), shots: Math.round(num(w.shots, 1, 99, 2)), style: pick(w.style, id(STYLES), ref?.video.reading?.style ?? 'serif'), anim: pick(w.anim, id(ANIMS), ref?.video.reading?.anim ?? 'beat'), place: pick(w.place, id(PLACES), ref?.video.reading?.place ?? 'middle') }] : [] })
  return { shots: shots.map((s) => s.shot), secs: shots.map((s) => s.secs), words, track: pick(r.track, KITS.map((k) => k.name), KITS[0].name), from: own && typeof r.music_start === 'number' ? num(r.music_start, 0, music.buffer.duration, 0) : null,
    look: pick(r.look, [...RECIPES, ...SIMS].map((x) => x.name), '') || null, pulse: typeof r.pulse === 'boolean' ? r.pulse : null, animate: r.animate === true,
    caption: str(r.caption), tags: strs(r.tags, 8).map((t) => t.replace(/[#\s]/g, '')), music: str(r.music), why: str(r.why),
    scenes: list(r.scenes).slice(0, 3).map((s) => ({ prompt: str(s?.prompt), seconds: num(s?.seconds, 2, 10, 4), before: shots[Math.round(num(s?.before, 0, shots.length - 1, 0))].shot.id })).filter((s) => s.prompt) }
}
/** Puts pictures into the reference's shots: its lengths, its movement, its transitions. */
export const follow = (cuts: Cut[], from: Shot[]) => cuts.map((c, i) => { const s = from[i % from.length], again = i >= from.length; return { secs: c.secs, shot: { ...s, id: crypto.randomUUID(), motion: s.motion === 'still' ? 'still' as const : c.motion, enter: i ? c.enter : 'cut' as const, zoom: again && s.zoom < 1.3 && Math.floor(i / from.length) % 2 ? 1.45 : s.zoom } } })

/** Seconds become whole beats. Cuts are rounded one after another, so the rounding never adds up. A slow track gets half beats when the shots are faster than it. */
export function toBeats(secs: number[], music: Music, fromStart: boolean): { music: Music; start: number; beats: number[] } {
  const mid = [...secs].sort((a, b) => a - b)[secs.length >> 1]
  let m = music, start = fromStart ? 0 : m.best
  while (mid < (60 / m.bpm) * 0.75 && m.bpm < 260) { m = respace(m, 'double'); start *= 2 }
  const g = grid({ start, bpm: m.bpm } as Reel, m), lead = fromStart ? m.beats[0] : 0, beats: number[] = []
  let t = 0, at = 0
  for (const s of secs) { t += s; const b = Math.max(at + 1, Math.round(g.beat(Math.max(0, t - lead)))); beats.push(b - at); at = b }
  return { music: m, start, beats }
}
export function layWords(plan: PlanWords[], shots: Shot[], beat: number): Words[] {
  const at = starts({ shots } as Reel), end = at[at.length - 1], least = Math.max(2, Math.ceil(1.4 / beat))
  let free = 0
  return [...plan].sort((a, b) => a.shot - b.shot).flatMap((w) => {
    const from = Math.max(free, at[w.shot]), to = Math.min(end, Math.max(at[Math.min(shots.length, w.shot + w.shots)], from + least))
    if (to - from < Math.min(2, least)) return []
    free = to
    return [newWords({ text: w.text, at: from, beats: to - from, style: w.style, anim: w.anim, place: w.place })]
  })
}

export interface Tips { good: string; tips: { title: string; text: string }[] }
/** Claude looks at the reel as it stands and says what would make it better. */
export async function review(media: Media[], reel: Reel, music: Music | null, g: Grid, question: string, brief: Brief, frames: Blob | null): Promise<Tips> {
  const at = starts(reel), s = (v: number) => Math.round(v * 10) / 10
  const r = await ask(`You are an experienced editor of photography reels giving honest feedback to a photographer. ${frames ? 'The first image is the reel as it stands: one frame per shot, in order, exactly as cropped and with its text. The second is a contact sheet of all the files they have.' : 'There is no edit yet. The image is a contact sheet of the files they have: say what reel they would make and how.'}
${frames ? `The reel lasts ${s(g.time(at[at.length - 1]))} seconds. Shots: ${JSON.stringify(reel.shots.map((x, i) => ({ shot: i + 1, file: media.findIndex((m) => m.id === x.media) + 1, seconds: s(g.time(at[i + 1]) - g.time(at[i])), motion: x.motion, enter: x.enter, fit: x.fit })))}. Text: ${JSON.stringify(reel.words.map((w) => ({ text: w.text, from: s(g.time(w.at)), seconds: s(g.time(w.at + w.beats) - g.time(w.at)) })))}. Music: ${music ? `${JSON.stringify(music.name)}, ${Math.round(music.bpm)} beats a minute` : 'none'}.` : ''}
What they were going for: ${JSON.stringify([brief.idea, brief.technique].filter(Boolean).join(' / ').slice(0, 2000) || 'not said')}
Their question: ${JSON.stringify(question.slice(0, 1200) || 'What would make this better?')}

Judge what you can see: the first second, order, pace, crops, text that is hard to read or covers the subject, repetition, the ending. Be specific: name shot numbers and seconds. Say plainly what does not work. You cannot hear the music or see movement, so do not judge them. Write in the language of their question; if there is none, in ${JSON.stringify(navigator.language)}.

Reply with only this JSON object:
{"good":"one sentence on what already works, or empty","tips":[{"title":"at most 6 words","text":"what to change and why, one or two sentences"}]}
Give 2 to 5 tips, the most useful first.`, { images: frames ? [frames, await contactSheet(media)] : [await contactSheet(media)], cache: false })
  const tips = list(r.tips).slice(0, 5).map((t) => ({ title: str(t?.title), text: str(t?.text) })).filter((t) => t.text)
  if (!tips.length) throw new Error('Claude gave no feedback this time. Try again.')
  return { good: str(r.good), tips }
}
