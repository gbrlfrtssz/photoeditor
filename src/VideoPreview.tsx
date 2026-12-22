import type { ReactNode } from 'react'
import type { Photo } from './types'

/** A drawing of the planned video page. Nothing here edits or generates video: the mock is inert and says so at the top.
    The example reel is 15 seconds at two beats a second. Positions are in beats, and every cut lands on one. */
const BEATS = 30, at = (b: number) => `${(b / BEATS) * 100}%`
type Kind = 'alley' | 'crossing' | 'train'
const SCENES: [number, number, Kind, string][] = [[0, 6, 'alley', 'Walking an alley'], [14, 4, 'crossing', 'Over the crossing'], [26, 4, 'train', 'Train window']]
const PHOTOS: [number, number, number][] = [[6, 2, 20], [8, 2, 60], [10, 1, 35], [11, 1, 85], [12, 2, 50], [18, 2, 10], [20, 1, 70], [21, 1, 40], [22, 2, 90], [24, 2, 30]]
const WORDS: [number, number, string][] = [[0, 6, 'This is me'], [6, 8, 'and the photos I took in Japan'], [18, 8, 'Early light, every street']]
const wave = Array.from({ length: 240 }, (_, i) => { const b = (i / 240) * BEATS, near = 1 - (b % 1); return 14 + near ** 2 * (Math.floor(b) % 4 ? 42 : 74) + Math.abs(Math.sin(i * 2.3)) * 10 })

/** First-person street views in flat greys. They stand in for clips that an AI would generate later. */
const Scene = ({ kind }: { kind: Kind }) => (
  <svg viewBox="0 0 90 160" preserveAspectRatio="xMidYMid slice" className="size-full" aria-hidden>
    {kind === 'alley' && <><path d="M0 0h90v160H0z" fill="#777" /><path d="M0 0 38 58v30L0 150zM90 0 52 58v30l38 62z" fill="#3d3d3d" /><path d="M0 24 38 66v8L0 62zM90 24 52 66v8l38-12z" fill="#565656" /><path d="M0 150 38 88h14l38 62v10H0z" fill="#2c2c2c" /><path d="M0 14 90 30M0 22l90-12M8 30l74-4" stroke="#1c1c1c" strokeWidth=".6" /><path d="M10 0h3v140h-3zM74 22h2v98h-2z" fill="#1f1f1f" /><path d="M16 66h7v20h-7zM66 62h8v24h-8zM29 72h4v10h-4zM58 71h4v11h-4z" fill="#a9a9a9" /><path d="M45 92v6M45 106v11M45 128v18" stroke="#6b6b6b" strokeWidth="1" /></>}
    {kind === 'crossing' && <><path d="M0 0h90v160H0z" fill="#6f6f6f" /><path d="M0 20h26v66H0zM30 40h18v46H30zM54 10h36v76H54z" fill="#3b3b3b" /><path d="M4 28h10v26H4zM60 20h12v40H60zM78 30h8v22h-8z" fill="#9b9b9b" /><path d="M0 86h90v74H0z" fill="#2b2b2b" /><path d="M30 92h30l1 4H29zM25 101h40l2 6H23zM18 113h54l3 9H15zM9 129h72l4 13H5z" fill="#b5b5b5" /></>}
    {kind === 'train' && <><path d="M0 0h90v160H0z" fill="#262626" /><path d="M8 26h74v78H8z" fill="#8a8a8a" /><path d="M8 84l16-20 12 12 16-26 30 34v20H8z" fill="#575757" /><path d="M8 92h74v12H8z" fill="#424242" /><path d="M44 26h2v78h-2zM0 112h90v5H0z" fill="#1a1a1a" /><path d="M20 0v14M70 0v14" stroke="#777" strokeWidth="1.500" /><circle cx="20" cy="18" r="4" fill="none" stroke="#777" strokeWidth="1.500" /><circle cx="70" cy="18" r="4" fill="none" stroke="#777" strokeWidth="1.500" /></>}
  </svg>
)
const Picture = ({ photo, x }: { photo: Photo | null; x: number }) => photo ? <img src={photo.url} alt="" className="size-full object-cover" style={{ objectPosition: `${x}% 50%` }} /> : <svg viewBox="0 0 60 60" className="size-full bg-[#383838]" aria-hidden><path d="M16 19h28v22H16zM16 36l8-7 7 6 5-4 8 7" fill="none" stroke="#8a8a8a" strokeWidth="1" /></svg>

const Shot = ({ tag, text, className, children }: { tag: string; text: string; className: string; children: ReactNode }) => (
  <div className={`relative aspect-[9/16] shrink-0 overflow-hidden bg-raven outline outline-[#4a4a4a] ${className}`}>{children}
    <span className="narrow absolute top-2 left-2 rounded-[3px] bg-black/75 px-1.5 py-0.5 text-white">{tag}</span>
    <p className="absolute inset-x-2 bottom-[14%] text-center leading-tight font-semibold text-balance text-white [text-shadow:0_1px_6px_rgb(0_0_0/0.9)]">{text}</p>
  </div>
)
const Row = ({ name, children, tall }: { name: string; children: ReactNode; tall?: boolean }) => (
  <div className="grid grid-cols-[4rem_1fr] border-t border-line sm:grid-cols-[5.500rem_1fr]"><span className="narrow flex items-center bg-panel px-3 text-dim">{name}</span><div className={`relative overflow-hidden ${tall ? 'h-12' : 'h-8'}`}>{children}</div></div>
)
const clip = (b: number, n: number) => ({ left: at(b), width: `calc(${at(n)} - 2px)` })

export default function VideoPreview({ photo }: { photo: Photo | null }) {
  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line bg-panel px-4 py-3">
        <h1 className="text-lg font-semibold">Video, a preview of what is planned</h1>
        <p>This page is a drawing. It does not create or edit video yet.</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
        <div className="flex flex-col lg:grid lg:h-full lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[minmax(0,1fr)_auto] min-[112.5rem]:grid-cols-[minmax(0,1fr)_420px]">
          <div className="flex min-h-0 items-center justify-center gap-3 overflow-hidden bg-stage p-4 max-lg:h-[340px] sm:gap-6 sm:p-5" inert>
            <Shot tag="AI scene" text="This is me" className="h-full max-h-[760px] text-xl"><Scene kind="alley" /></Shot>
            <Shot tag={photo ? 'Your photo' : 'Photo'} text="and the photos I took in Japan" className="h-[62%] max-h-[520px]"><Picture photo={photo} x={20} /></Shot>
            <Shot tag="AI scene" text="" className="h-[62%] max-h-[520px] max-xl:hidden"><Scene kind="crossing" /></Shot>
          </div>
          <aside className="order-3 border-line bg-panel p-4 max-lg:border-t lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:overflow-y-auto lg:border-l">
            <h2 className="text-lg font-semibold">Describe the reel</h2>
            <p className="mt-1 text-dim">Planned: you write a brief and choose photos. AI makes the scenes between them, places the text and cuts everything to the beat.</p>
            <label className="mt-4 block text-dim" htmlFor="brief">Example brief (not working yet)</label>
            <textarea id="brief" disabled rows={6} className="field mt-1 resize-none opacity-70" defaultValue={'Walk through streets in Japan, seen through my eyes. Text: "This is me and the photos I took in Japan". Then my photos, cut fast to the beat, one track all the way through.'} />
            <button className="btn-main mt-3 w-full" disabled>Create reel, not available yet</button>
            <h3 className="mt-6 font-semibold">What it is meant to make</h3>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5"><dt>Your photos</dt><dd className="text-dim">a trip or a series, in rhythm</dd><dt>Technique</dt><dd className="text-dim">how a photo was made</dd><dt>Ideas</dt><dd className="text-dim">what to shoot next</dd><dt>Tips</dt><dd className="text-dim">one short lesson per reel</dd></dl>
            <p className="mt-5 text-dim">AI scenes are always marked as AI, and your face and body never appear in them.</p>
          </aside>
          <figure className="border-t border-line bg-raven" inert aria-label="Drawing of a timeline: AI scenes, photos, text and one audio track, with cuts on the beat">
            <div className="relative ml-[4rem] h-7 sm:ml-[5.500rem]">
              {[0, 5, 10].map((s) => <span key={s} className="narrow num absolute top-0.5 pl-1 text-dim" style={{ left: at(s * 2) }}>0:{String(s).padStart(2, '0')}</span>)}
              {Array.from({ length: BEATS }, (_, b) => <span key={b} className={`absolute bottom-0 w-px ${b % 4 ? 'h-1 bg-[#6a6a6a]' : 'h-2 bg-powder'}`} style={{ left: at(b) }} />)}
            </div>
            <div className="relative">
              <Row name="Scene" tall>{SCENES.map(([b, n, k, t]) => <span key={b} className="absolute inset-y-1 overflow-hidden rounded-[3px] border border-dashed border-[#8a8a8a]" style={clip(b, n)}><Scene kind={k} /><span className="narrow absolute inset-x-0 bottom-0 truncate bg-black/75 px-1.5 text-white">AI<span className="max-sm:hidden">: {t}</span></span></span>)}</Row>
              <Row name="Photos" tall>{PHOTOS.map(([b, n, x]) => <span key={b} className="absolute inset-y-1 overflow-hidden rounded-[3px]" style={clip(b, n)}><Picture photo={photo} x={x} /></span>)}</Row>
              <Row name="Text">{WORDS.map(([b, n, t]) => <span key={b} className="narrow absolute inset-y-1 truncate rounded-[3px] bg-powder px-1.5 leading-6 text-raven" style={clip(b, n)}>{t}</span>)}</Row>
              <Row name="Audio"><svg viewBox="0 0 240 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden><path d={wave.map((v, i) => `M${i + 0.5},${50 - v / 2}V${50 + v / 2}`).join('')} stroke="#7d8f9c" strokeWidth="0.600" /></svg></Row>
              <div className="pointer-events-none absolute inset-y-0 right-0 left-[4rem] sm:left-[5.500rem]">
                {[4, 8, 12, 16, 20, 24, 28].map((b) => <span key={b} className="absolute inset-y-0 w-px bg-white/15" style={{ left: at(b) }} />)}
                <span className="absolute inset-y-0 w-0.5 -translate-x-px bg-pop" style={{ left: at(3) }}><span className="absolute -top-1.5 left-[-3.500px] size-[9px] rotate-45 bg-pop" /></span>
              </div>
            </div>
          </figure>
        </div>
      </div>
    </main>
  )
}
