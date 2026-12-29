import { useRef, useState, type ReactNode } from 'react'
import { Art, REEL_STEPS } from '../art'
import { Logo, Segments } from '../chrome'
import { useAI } from '../open'
import { Mark } from '../pencil'
import { Busy, Notice } from '../ui'
import type { Media } from './model'
import type { RefVideo } from './reference'
import { MOST, type StyleSheet } from './style'

export const LANGS: [string, string][] = [['', 'Any language'], ['pt', 'Portuguese'], ['en', 'English'], ['es', 'Spanish'], ['ja', 'Japanese']]
const Pick = ({ label, accept, onFiles, children, className }: { label: string; accept: string; onFiles: (f: File[]) => void; children: ReactNode; className: string }) => {
  const ref = useRef<HTMLInputElement>(null)
  return <><input ref={ref} type="file" multiple accept={accept} className="hidden" aria-label={label} onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = '' }} /><button className={className} onClick={() => ref.current?.click()}>{children}</button></>
}
/** The style videos, wherever they are shown: up to five recordings, links waiting to be recorded, and the styles kept from before. */
export function StyleVideos({ refs, links, sheet, sheets, busy, onFiles, onRemove, onLinks, onSheet, onForget }: { refs: RefVideo[]; links: string[]; sheet: StyleSheet | null; sheets: StyleSheet[]; busy: boolean; onFiles: (f: File[]) => void; onRemove: (r: RefVideo) => void; onLinks: (l: string[]) => void; onSheet: (s: StyleSheet | null) => void; onForget: (s: StyleSheet) => void }) {
  const [text, setText] = useState(''), room = MOST - refs.length
  const paste = () => { const l = (text.match(/https?:\/\/[^\s,]+/g) ?? []).filter((x) => URL.canParse(x)); if (l.length) { onLinks([...new Set([...links, ...l])].slice(0, Math.max(0, room))); setText('') } }
  return <div>
    {refs.length > 0 && <ul className="mb-3 grid gap-2">{refs.map((r) => <li key={r.strip} className="flex items-center gap-3"><img src={r.strip} alt={`Frames of ${r.name}`} className="h-12 min-w-0 flex-1 object-cover" /><span className="num narrow w-24 shrink-0">{r.cuts.length} {r.cuts.length === 1 ? 'shot' : 'shots'}<br />{(r.secs / r.cuts.length).toFixed(1)} s each</span><button className="narrow shrink-0 underline underline-offset-2" disabled={busy} aria-label={`Remove ${r.name}`} onClick={() => onRemove(r)}>Remove</button></li>)}</ul>}
    {links.length > 0 && <ul className="mb-3 grid gap-1.5" aria-label="Links to record">{links.map((l) => <li key={l} className="flex items-center gap-3"><a href={l} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate underline underline-offset-2">{l.replace(/^https?:\/\/(www\.)?/, '')}</a><button className="narrow shrink-0 underline underline-offset-2" onClick={() => onLinks(links.filter((x) => x !== l))}>Remove</button></li>)}</ul>}
    {links.length > 0 && <p className="mb-3 text-dim">This page cannot watch a link. Open each one, record your screen while it plays, and add the recordings here.</p>}
    {room > 0 && <div className="flex flex-wrap items-center gap-2">
      <Pick label="Choose style videos" accept="video/*" onFiles={onFiles} className="btn">{refs.length ? `Add up to ${room} more` : 'Add screen recordings'}</Pick>
      <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); paste() }}><input className="field !w-auto min-w-28 flex-1" aria-label="Paste links to reels you like" placeholder="or paste links" value={text} onChange={(e) => setText(e.target.value)} onBlur={paste} /></form></div>}
    {sheets.length > 0 && <div className="mt-3"><p className="text-dim">Styles from before</p><div className="mt-1 flex flex-wrap gap-2">{sheets.map((s) => <span key={s.id} className={`flex items-center rounded-full ${sheet?.id === s.id ? 'bg-ink text-raven' : 'bg-raised'}`}><button className="py-2 pl-4 font-medium" aria-pressed={sheet?.id === s.id} title={s.summary} disabled={busy} onClick={() => onSheet(sheet?.id === s.id ? null : s)}>{s.name}</button><button className="px-3 py-2 opacity-60 hover:opacity-100" aria-label={`Forget ${s.name}`} onClick={() => onForget(s)}>✕</button></span>)}</div></div>}
  </div>
}

export interface Wishes { idea: string; seconds: string; talk: boolean; lang: string }
/** The first screen of the reel: what goes in, what it should look like, and go. */
export default function ReelStart({ back, spaces, over, media, styles, wishes, onWishes, busy, error, stop, roll, onFiles, onDrop, onCreate, onQuick }: { back?: ReactNode; spaces: ReactNode; over: boolean; media: Media[]; styles: ReactNode; wishes: Wishes; onWishes: (w: Partial<Wishes>) => void; busy: string; error: string; stop?: ReactNode; roll: number; onFiles: (f: File[]) => void; onDrop: (m: Media) => void; onCreate: () => void; onQuick: () => void }) {
  const ai = useAI(), [at, setAt] = useState(0), clips = media.some((m) => m.kind === 'clip'), ready = media.length > 0 || roll > 0
  const col = (i: number, title: string, body: ReactNode) => <li key={i} className={`${i === at ? 'on' : ''} !block`} onPointerEnter={() => setAt(i)}><span className="relative block"><Art draw={REEL_STEPS[i][1]} />{i === at && <Mark />}</span><h2 className="mt-3 mb-2 text-[21px] font-medium">{i + 1}. {title}</h2>{body}</li>
  return (
    <section className={`blue ${over ? 'over' : ''}`} aria-label="Make a reel">
      <div className="top"><p className="brand"><Logo /><span>Afterframe</span></p>{spaces}{back ?? <i />}</div>
      <div className="hero"><h1>Cut a reel</h1><p className="act text-dim">Your photos and clips, in the style of reels you like. Cuts, captions, sound effects and music are done for you, and you see the storyboard first.</p></div>
      <ol className="steps three reel-steps">
        {col(0, 'Your photos and clips', <>
          {media.length > 0 && <ul className="mb-3 flex flex-wrap gap-1.5" aria-label="Your files">{media.map((m) => <li key={m.id} className="group relative size-14"><img src={m.thumb} alt={m.name} title={m.name} className="size-full object-cover" />{m.kind === 'clip' && <span className="absolute bottom-0 left-0 bg-[#131313]/80 px-1 text-[12px] text-white">Clip</span>}<button aria-label={`Remove ${m.name}`} disabled={!!busy} className="absolute top-0 right-0 grid size-5 place-items-center bg-[#131313] text-[11px] text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" onClick={() => onDrop(m)}>✕</button></li>)}</ul>}
          {roll > 0 && !media.length && <p className="mb-2 text-dim">The {roll === 1 ? 'photo' : `${roll} photos`} open in Photo, with {roll === 1 ? 'its edit' : 'their edits'}. Add files here to use those instead.</p>}
          <Pick label="Choose photos and clips" accept=".raf,.RAF,.jpg,.jpeg,.png,.webp,video/*" onFiles={onFiles} className={ready ? 'btn' : 'btn-main'}>{media.length ? 'Add more' : 'Add photos and clips'}</Pick>
          {clips && <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2"><label className="flex items-center gap-2"><input type="checkbox" checked={wishes.talk} onChange={(e) => onWishes({ talk: e.target.checked })} />Someone talks: write captions</label>{wishes.talk && <select className="field !w-auto" aria-label="Language spoken" value={wishes.lang} onChange={(e) => onWishes({ lang: e.target.value })}>{LANGS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>}</div>}
        </>)}
        {col(1, 'Reels you like, 1 to 5', styles)}
        {col(2, ai ? 'What it is about' : 'How long it is', <>
          {ai && <textarea rows={3} className="field resize-y" aria-label="What the reel is about" placeholder="Two weeks in Japan, calm at first, then the lights of Tokyo" value={wishes.idea} onChange={(e) => onWishes({ idea: e.target.value })} />}
          <Segments label="Length" value={wishes.seconds} options={[['0', 'Auto'], ['10', '10 s'], ['15', '15 s'], ['20', '20 s'], ['30', '30 s']]} onChange={(seconds) => onWishes({ seconds })} className="mt-2" />
          {busy ? <div className="mt-3"><Busy>{busy}</Busy>{stop}</div> : <div className="mt-3 flex flex-wrap items-center gap-2"><button className="btn-main !px-6 !py-3" disabled={!ready} onClick={onCreate}>Make the storyboard</button><button className="quiet" disabled={!ready} onClick={onQuick}>Quick cut</button></div>}
          {!busy && error && <div className="mt-3"><Notice bad>{error}</Notice></div>}
        </>)}
      </ol>
    </section>
  )
}
