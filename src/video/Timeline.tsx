import { useEffect, useMemo, useRef, useState, type PointerEvent as PE } from 'react'
import { starts, total, type Grid, type Media, type Music, type Reel } from './model'

export type Sel = { kind: 'shot' | 'words'; id: string } | null
const stamp = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
type Drag = { what: 'seek' | 'move' | 'size' | 'wmove' | 'wsize'; id: string; x: number; from: number; moved: boolean }

export default function Timeline({ reel, media, music, g, sel, playhead, onSel, onSeek, onReel, onMusic }: { reel: Reel; media: Map<string, Media>; music: Music | null; g: Grid; sel: Sel; playhead: (el: HTMLElement | null) => void; onSel: (s: Sel) => void; onSeek: (beat: number) => void; onReel: (f: (r: Reel) => Reel, key: string) => void; onMusic: () => void }) {
  const box = useRef<HTMLDivElement>(null), [wide, setWide] = useState(900), drag = useRef<Drag | null>(null), [held, setHeld] = useState('')
  useEffect(() => { const o = new ResizeObserver(([e]) => setWide(e.contentRect.width)); o.observe(box.current!); return () => o.disconnect() }, [])
  const n = total(reel), at = starts(reel), room = Math.max(n + 2, 16), px = Math.max(13, (wide - 16) / room), W = Math.max(wide, room * px)
  const down = (what: Drag['what'], id: string, from: number) => (e: PE) => {
    if (e.button) return
    e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { what, id, x: e.clientX, from, moved: false }
    if (what === 'seek') onSeek(pos(e)); else { onSel({ kind: what[0] === 'w' ? 'words' : 'shot', id }); setHeld(id) }
  }
  const pos = (e: PE) => Math.max(0, Math.min(n, (e.clientX - box.current!.getBoundingClientRect().left + box.current!.scrollLeft) / px))
  const move = (e: PE) => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.abs(e.clientX - d.x) < 4 && d.what !== 'seek') return
    d.moved = true
    const by = Math.round((e.clientX - d.x) / px), key = d.what + d.id
    if (d.what === 'seek') onSeek(pos(e))
    else if (d.what === 'size') onReel((r) => ({ ...r, shots: r.shots.map((s) => s.id === d.id ? { ...s, beats: Math.max(1, Math.min(32, d.from + by)) } : s) }), key)
    else if (d.what === 'wsize') onReel((r) => ({ ...r, words: r.words.map((w) => w.id === d.id ? { ...w, beats: Math.max(1, Math.min(total(r) - w.at, d.from + by)) } : w) }), key)
    else if (d.what === 'wmove') onReel((r) => ({ ...r, words: r.words.map((w) => w.id === d.id ? { ...w, at: Math.max(0, Math.min(total(r) - w.beats, d.from + by)) } : w) }), key)
    else {
      const b = pos(e)
      onReel((r) => {
        const i = r.shots.findIndex((s) => s.id === d.id), rest = r.shots.filter((s) => s.id !== d.id)
        let k = 0, sum = 0
        while (k < rest.length && b > sum + rest[k].beats / 2) sum += rest[k++].beats
        return k === i ? r : { ...r, shots: [...rest.slice(0, k), r.shots[i], ...rest.slice(k)] }
      }, key)
    }
  }
  const up = () => { drag.current = null; setHeld('') }
  const wave = useMemo(() => {
    if (!music || !n) return ''
    let o = ''
    for (let x = 0; x < n * px; x += 3) { const t = g.time(x / px), m = music.beats.length >= 8 && g.loop ? g.from + (t % g.loop) : t, v = music.peaks[Math.min(music.peaks.length - 1, Math.floor((m / music.buffer.duration) * music.peaks.length))] ?? 0; o += `M${x + 1.5} ${17 - v * 14}V${17 + v * 14}` }
    return o
  }, [music, g, n, px])
  const handle = 'absolute inset-y-0 right-0 z-10 w-2.5 cursor-ew-resize touch-none rounded-r-[3px] hover:bg-powder/70'
  const label = 'narrow flex items-center bg-panel px-3 text-dim'
  return (
    <section aria-label="Timeline" className="grid shrink-0 grid-cols-[3.8rem_minmax(0,1fr)] border-t border-line bg-raven sm:grid-cols-[5rem_minmax(0,1fr)]">
      <div className="grid grid-rows-[24px_64px_34px_40px] border-r border-line"><span className="bg-panel" /><span className={`${label} border-t border-line`}>Shots</span><span className={`${label} border-t border-line`}>Text</span><span className={`${label} border-t border-line`}>Music</span></div>
      <div ref={box} className="overflow-x-auto overflow-y-hidden" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="relative grid grid-rows-[24px_64px_34px_40px]" style={{ width: W }}>
          <div className="relative cursor-pointer touch-none" onPointerDown={down('seek', '', 0)}>
            {Array.from({ length: Math.floor(room) + 1 }, (_, b) => <span key={b} className={`pointer-events-none absolute bottom-0 w-px ${b % 4 ? 'h-1 bg-[#5a5a5a]' : 'h-2.5 bg-[#9a9a9a]'}`} style={{ left: b * px }} />)}
            {Array.from({ length: Math.floor(room / 8) + 1 }, (_, i) => <span key={i} className="narrow num pointer-events-none absolute top-0 pl-1 text-dim" style={{ left: i * 8 * px }}>{stamp(g.time(i * 8))}</span>)}
          </div>
          <div className="relative border-t border-line">
            {reel.shots.map((s, i) => {
              const m = media.get(s.media), on = sel?.id === s.id
              return (
                <div key={s.id} role="button" tabIndex={0} aria-pressed={on} aria-label={`Shot ${i + 1}, ${m?.name}, ${s.beats} ${s.beats === 1 ? 'beat' : 'beats'}`} onFocus={(e) => e.target === e.currentTarget && e.target.matches(':focus-visible') && onSel({ kind: 'shot', id: s.id })}
                  className={`absolute inset-y-1 cursor-grab touch-none overflow-hidden rounded-[3px] bg-raised bg-left bg-repeat-x outline-offset-[-2px] select-none ${on ? 'outline-2 outline-powder' : ''} ${held === s.id ? 'z-20 cursor-grabbing opacity-85' : ''}`}
                  style={{ left: at[i] * px + 1, width: s.beats * px - 2, backgroundImage: m && `url(${m.thumb})`, backgroundSize: 'auto 100%' }} onPointerDown={down('move', s.id, 0)}>
                  {s.enter !== 'cut' && <span aria-hidden className="absolute top-0 left-0 size-0 border-t-[11px] border-r-[11px] border-t-powder border-r-transparent" />}
                  {(m?.kind === 'clip') && <span className="narrow absolute bottom-0.5 left-0.5 rounded-[2px] bg-black/75 px-1 text-[11px] text-white">{m.still ? '3D' : m.ai ? 'AI clip' : 'Clip'}</span>}
                  <span className={handle} onPointerDown={down('size', s.id, s.beats)} />
                </div>
              )
            })}
          </div>
          <div className="relative border-t border-line">
            {reel.words.map((w) => <div key={w.id} role="button" tabIndex={0} aria-pressed={sel?.id === w.id} aria-label={`Text: ${w.text}`} onFocus={(e) => e.target === e.currentTarget && e.target.matches(':focus-visible') && onSel({ kind: 'words', id: w.id })} onPointerDown={down('wmove', w.id, w.at)}
              className={`narrow absolute inset-y-1 cursor-grab touch-none truncate rounded-[3px] px-2 leading-[25px] text-raven select-none ${sel?.id === w.id ? 'bg-white outline-2 outline-powder' : 'bg-[#a9bccb]'}`} style={{ left: w.at * px + 1, width: w.beats * px - 2 }}>{w.text}<span className={handle} onPointerDown={down('wsize', w.id, w.beats)} /></div>)}
          </div>
          <button className="relative border-t border-line text-left" onClick={onMusic} aria-label="Music settings">{wave ? <svg width={n * px} height="34" aria-hidden><path d={wave} stroke="#7d93a3" strokeWidth="1.6" /></svg> : <span className="narrow px-3 text-dim">No music yet. Choose a track.</span>}</button>
          <div ref={playhead} className="pointer-events-none absolute inset-y-0 left-0 z-30 w-0.5 -translate-x-px bg-pop" data-px={px}><span className="absolute top-0 left-[-4px] h-3 w-2.5 bg-pop [clip-path:polygon(0_0,100%_0,100%_55%,50%_100%,0_55%)]" /></div>
        </div>
      </div>
    </section>
  )
}
