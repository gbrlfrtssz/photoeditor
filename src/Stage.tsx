import { useEffect, useState, type ReactNode } from 'react'
import { ReactCompareSlider } from 'react-compare-slider'
import { run } from './engineClient'
import type { Config, Photo, Reference } from './types'

export type View = 'compare' | 'original' | 'edited' | 'side'

/** Asks the engine for a quick small render while a slider moves, then a full preview once it settles. */
export function useEdited(photo: Photo | null, config: Config, untouched: boolean) {
  const [out, setOut] = useState<{ url: string; id: string } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!photo || untouched) { setError(''); setOut(null); return }
    let stale = false
    const draw = async (size: number) => {
      try {
        const url = URL.createObjectURL(await run<Blob>('render', { config, size }))
        if (stale) return URL.revokeObjectURL(url)
        const im = new Image()
        im.src = url
        await im.decode().catch(() => {})
        if (stale) return URL.revokeObjectURL(url)
        setOut({ url, id: photo.id })
        setError('')
      } catch (e) { if (!stale) setError((e as Error).message) }
    }
    const a = setTimeout(() => draw(900), 40), b = setTimeout(() => draw(1600), 380)
    return () => { stale = true; clearTimeout(a); clearTimeout(b) }
  }, [photo, config, untouched])
  useEffect(() => () => { if (out) URL.revokeObjectURL(out.url) }, [out])
  const original = photo?.url ?? ''
  return { edited: !untouched && out && out.id === photo?.id ? out.url : original, original, error }
}

const Tag = ({ children, right }: { children: ReactNode; right?: boolean }) => <span className={`pointer-events-none absolute top-2 z-10 rounded bg-black/60 px-2 py-0.5 text-white ${right ? 'right-2' : 'left-2'}`}>{children}</span>
const Frame = ({ src, label, ratio, children }: { src?: string; label: string; ratio: number; children?: ReactNode }) => (
  <div className="flex size-full items-center justify-center" style={{ containerType: 'size' }}>
    <div className="relative overflow-hidden" style={{ width: `min(100cqw, calc(100cqh * ${ratio}))`, aspectRatio: ratio }}>
      {children ?? <><Tag>{label}</Tag><img src={src} alt={label} className="size-full object-contain" draggable={false} /></>}
    </div>
  </div>
)

export default function Stage({ photo, reference, referenceSrc, view, original, edited, layer }: { photo: Photo; reference: Reference | null; referenceSrc: string; view: View; original: string; edited: string; layer?: ReactNode }) {
  const ratio = photo.width / photo.height
  const [refRatio, setRefRatio] = useState(1.5)
  useEffect(() => { if (!referenceSrc) return; const i = new Image(); i.onload = () => setRefRatio(i.naturalWidth / i.naturalHeight); i.src = referenceSrc }, [referenceSrc])
  if (layer) return <Frame label="Edited" ratio={ratio}><img src={edited} alt="Edited" className="size-full" draggable={false} />{layer}</Frame>
  if (view === 'side') {
    const wide = ratio > 1.15
    return (
      <div className={`grid size-full gap-3 ${reference ? (wide ? 'grid-cols-2 grid-rows-2' : 'grid-cols-3') : wide ? 'grid-rows-2' : 'grid-cols-2'}`}>
        <Frame src={original} label="Original" ratio={ratio} />
        {reference && <Frame src={referenceSrc} label="Reference" ratio={refRatio} />}
        <div className={reference && wide ? 'col-span-2' : ''}><Frame src={edited} label="Edited" ratio={ratio} /></div>
      </div>
    )
  }
  if (view === 'compare') return (
    <Frame label="Before and after" ratio={ratio}>
      <Tag>Before</Tag><Tag right>After</Tag>
      <ReactCompareSlider className="size-full" itemOne={<img src={original} alt="Before" className="size-full" draggable={false} />} itemTwo={<img src={edited} alt="After" className="size-full" draggable={false} />} />
    </Frame>
  )
  return <Frame src={view === 'original' ? original : edited} label={view === 'original' ? 'Original' : 'Edited'} ratio={ratio} />
}
