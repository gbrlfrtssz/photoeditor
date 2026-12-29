import { useRef, useState, type ReactNode } from 'react'
import { Art, EDIT_STEPS, REEL_STEPS } from '../art'
import { Logo } from '../chrome'
import { Mark } from '../pencil'
import { Notice } from '../ui'

export const isVideo = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name)
/** The first screen of Video: the look of one video, or a reel cut from many files. */
export default function VideoStart({ spaces, error, open, onBack, onFile, onReel }: { spaces: ReactNode; error: string; open?: string; onBack: () => void; onFile: (f: File) => void; onReel: () => void }) {
  const input = useRef<HTMLInputElement>(null), [at, setAt] = useState(0), [over, setOver] = useState(false), [bad, setBad] = useState('')
  const take = (l: File[]) => { const f = l.find(isVideo); if (f) onFile(f); else if (l.length) setBad('That is not a video. Use an MP4, MOV or WebM file.') }
  const choice = (i: number, art: string, title: string, text: string, act: ReactNode) => <li className={at === i ? 'on' : ''} onPointerEnter={() => setAt(i)}><span className="relative block"><Art draw={art} />{at === i && <Mark />}</span><div><h2>{title}</h2><p>{text}</p><div className="go">{act}</div></div></li>
  return (
    <section className={`blue ${over ? 'over' : ''}`} aria-label="Video" onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); setAt(0) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); take([...e.dataTransfer.files]) }}>
      <input ref={input} type="file" accept="video/*,.mp4,.mov,.m4v,.webm,.mkv" className="hidden" aria-label="Choose a video" onChange={(e) => { take([...(e.target.files ?? [])]); e.target.value = '' }} />
      <div className="top"><p className="brand"><Logo /><span>Afterframe</span></p>{spaces}<i /></div>
      <div className="hero"><h1>{over ? 'Let go to open' : 'Video'}</h1>{(bad || error) && <div className="act"><Notice bad>{bad || error}</Notice></div>}</div>
      <ol className="steps two">
        {choice(0, EDIT_STEPS[2][1], 'Edit a video', 'Looks, light, colour and glow on one video, the way you edit a photo.', <><button className="btn-main !px-6 !py-3" onClick={() => input.current?.click()}>{open ? 'Choose another video' : 'Choose a video'}</button>{open && <button className="quiet" onClick={onBack}>Back to your video</button>}</>)}
        {choice(1, REEL_STEPS[2][1], 'Cut a reel', 'Photos and clips cut to the beat, with captions and music.', <button className="btn-main !px-6 !py-3" onClick={onReel}>Start a reel</button>)}
      </ol>
    </section>
  )
}
