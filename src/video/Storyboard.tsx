import { useEffect, useRef } from 'react'
import { IconButton } from '../chrome'
import { hasAI } from '../open'
import { Busy, Notice } from '../ui'
import type { PlanWords } from './director'
import { draw, loadFonts } from './draw'
import { empty, ENTERS, grid, newShot, type Media, type Said, type Shot } from './model'
import { fxOf } from './sound'

export interface Row { shot: Shot; secs: number; note: string; words: PlanWords | null }
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s * 10) % 10)}`
let turn: Promise<unknown> = Promise.resolve()
/** The frame as the reel will show it, with its line of text. */
function Picture({ row, media }: { row: Row; media?: Media }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let gone = false
    turn = turn.then(async () => {
      if (gone || !media) return
      await loadFonts()
      const v = media.video
      if (v) { const t = Math.min(media.duration - 0.05, row.shot.from + Math.min(0.6, row.secs / 2)); if (Math.abs(v.currentTime - t) > 0.03) await new Promise<void>((yes) => { const on = () => { v.removeEventListener('seeked', on); yes() }; v.addEventListener('seeked', on); setTimeout(on, 1500); v.currentTime = t }) }
      const c = ref.current?.getContext('2d'); if (gone || !c) return
      const reel = { ...empty(), pulse: false, shots: [{ ...row.shot, enter: 'cut' as const, beats: 8 }], words: row.words ? [{ id: 'w', text: row.words.text, at: 0, beats: 8, style: row.words.style, anim: 'none' as const, place: row.words.place, size: 100 }] : [] }
      draw(c, 270, 480, reel, grid(reel, null), 1.5, () => (media.bitmap ? { image: media.bitmap, width: media.bitmap.width, height: media.bitmap.height } : v ? { image: v, width: media.width, height: media.height } : null), () => media.kind === 'clip')
    }).catch(() => {})
    return () => { gone = true }
  }, [row.shot, row.words, media])
  return <canvas ref={ref} width={270} height={480} className="block aspect-[9/16] w-full bg-raised" role="img" aria-label={media?.name} />
}
/** The plan, shot by shot, before anything is built. */
export default function Storyboard({ rows, media, said, why, busy, error, onRows, onMake, onAgain, onClose }: { rows: Row[]; media: Media[]; said: Record<string, Said[]>; why: string; busy: string; error: string; onRows: (r: Row[]) => void; onMake: () => void; onAgain: () => void; onClose: () => void }) {
  const set = (i: number, o: Partial<Row>) => onRows(rows.map((r, k) => (k === i ? { ...r, ...o } : r))), byId = new Map(media.map((m) => [m.id, m])), move = (i: number, d: number) => { const l = [...rows], [x] = l.splice(i, 1); l.splice(i + d, 0, x); onRows(l) }
  let t = 0
  return (
    <section className="layer rise" aria-label="Storyboard">
      <div className="top !grid-cols-[1fr_auto]"><h2>Storyboard</h2><IconButton icon="close" label="Close the storyboard" onClick={onClose} /></div>
      <div className="body">
        {why && <p className="mb-5 max-w-prose text-dim">{why}</p>}
        <ol className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-4 gap-y-7">
          {rows.map((r, i) => {
            const m = byId.get(r.shot.media), from = t, fx = fxOf(r.shot, i), talk = (said[r.shot.media] ?? []).filter((w) => w.z > r.shot.from && w.a < r.shot.from + r.secs).map((w) => w.w).join(' ')
            t += r.secs
            return <li key={r.shot.id} aria-label={`Scene ${i + 1}`}>
              <Picture row={r} media={m} />
              <p className="num mt-2 flex justify-between"><span className="font-semibold">{i + 1}</span><span className="text-dim">{clock(from)}</span></p>
              {r.note && <p className="leading-snug">{r.note}</p>}
              <p className="narrow text-dim">{ENTERS.find(([e]) => e === r.shot.enter)![1]}{fx ? `, ${fx} sound` : ''}</p>
              {talk && <p className="narrow mt-1 line-clamp-3">“{talk}”</p>}
              <input className="field mt-2 !px-3 !py-1.5" aria-label={`Text on scene ${i + 1}`} placeholder="No text" value={r.words?.text ?? ''} onChange={(e) => set(i, { words: e.target.value ? { style: rows.find((x) => x.words)?.words?.style ?? 'serif', anim: 'beat', place: talk ? 'top' : 'middle', shots: 1, shot: 0, ...r.words, text: e.target.value } : null })} />
              <select className="field narrow mt-1.5 !px-3 !py-1.5" aria-label={`File for scene ${i + 1}`} value={r.shot.media} onChange={(e) => { const n = byId.get(e.target.value)!; set(i, { shot: { ...newShot(n), id: r.shot.id, enter: r.shot.enter, fit: r.shot.fit, motion: n.kind === 'clip' ? 'still' : r.shot.motion === 'still' ? 'in' : r.shot.motion }, secs: n.kind === 'clip' ? Math.min(r.secs, n.duration) : r.secs }) }}>{media.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <div className="mt-1 flex items-center justify-between">
                <span className="flex items-center"><IconButton icon="minus" label={`Shorten scene ${i + 1}`} disabled={r.secs <= 0.4} onClick={() => set(i, { secs: Math.max(0.3, r.secs - 0.3) })} /><span className="num w-11 text-center">{r.secs.toFixed(1)} s</span><IconButton icon="plus" label={`Lengthen scene ${i + 1}`} disabled={m?.kind === 'clip' && r.shot.from + r.secs + 0.3 > m.duration} onClick={() => set(i, { secs: r.secs + 0.3 })} /></span>
              </div>
              <div className="narrow flex gap-3 text-dim"><button className="hover:text-ink" disabled={!i} aria-label={`Move scene ${i + 1} earlier`} onClick={() => move(i, -1)}>Earlier</button><button className="hover:text-ink" disabled={i === rows.length - 1} aria-label={`Move scene ${i + 1} later`} onClick={() => move(i, 1)}>Later</button><button className="hover:text-ink" disabled={rows.length < 2} aria-label={`Remove scene ${i + 1}`} onClick={() => onRows(rows.filter((_, k) => k !== i))}>Remove</button></div>
            </li>
          })}
        </ol>
      </div>
      <div className="foot flex-wrap">{busy ? <div className="min-w-60 flex-1"><Busy>{busy}</Busy></div> : error ? <div className="flex-1"><Notice bad>{error}</Notice></div> : <span className="num flex-1">{rows.length} scenes, about {Math.round(t)} seconds</span>}{hasAI() && <button className="quiet" disabled={!!busy} onClick={onAgain}>Plan it again</button>}<button className="btn-main" disabled={!!busy} onClick={onMake}>Make the reel</button></div>
    </section>
  )
}
