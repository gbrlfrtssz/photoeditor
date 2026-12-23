import { Busy, Notice, Palette, Section } from './ui'
import { useState } from 'react'
import { findPreset } from './claude'
import { hasAI, PUBLIC } from './open'
import type { Analysis, Direction, Photo, PresetFind, Reference } from './types'

const FIELDS: [keyof Analysis, string][] = [['main_subject', 'Main subject'], ['environment', 'Environment'], ['category', 'Category'], ['composition', 'Composition'], ['lighting', 'Lighting'], ['colour_palette', 'Colour palette'],
  ['colour_temperature', 'Colour temperature'], ['contrast', 'Contrast'], ['dynamic_range', 'Dynamic range'], ['shadows_and_highlights', 'Shadows and highlights'], ['mood', 'Mood']]

export function PhotoInfo({ photo }: { photo: Photo }) {
  const rows = [['Size', `${photo.width} × ${photo.height}`], ['Format', `${photo.format}, ${(photo.bytes / 1e6).toFixed(1)} MB`], ...photo.exif.map((e) => [e.label, e.value])]
  return <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-dim">{k}</dt><dd className="break-words">{v}</dd></div>)}</dl>
}

export function AnalysisPanel({ photo, film, analysis, busy, error, onRun, onSearch }: { photo: Photo; film: string | null; analysis: Analysis | null; busy: boolean; error: string; onRun: () => void; onSearch: () => void }) {
  return (
    <div>
      <Section title={photo.name}><PhotoInfo photo={photo} />{film && <p className="mt-1"><span className="text-dim">Shot in</span> {film}</p>}{photo.raf && <p className="mt-3 text-dim">The camera's own JPEG, with its film simulation baked in, opens first. The RAW replaces it once it is developed: more detail, a neutral look and highlights you can bring back. Switch between them over the photo. RAW decoding by LibRaw.</p>}</Section>
      {busy && <Busy>Looking at light, colour and composition…</Busy>}
      {error && <Notice bad onRetry={onRun}>{error}</Notice>}
      {!busy && !analysis && !error && <button className="btn-main" onClick={onRun}>Analyse photo</button>}
      {analysis && !busy && <>
        <Section title="What the AI sees">
          <dl className="space-y-3">{FIELDS.map(([k, n]) => <div key={k}><dt className="text-dim">{n}</dt><dd>{analysis[k] as string}</dd></div>)}</dl>
        </Section>
        <Section title="Measured from the pixels">
          <Palette colours={photo.measured.palette} />
          <p className="mt-2 text-dim">Middle brightness {photo.measured.median_brightness}, tonal range {photo.measured.contrast_range}, colour strength {photo.measured.average_chroma}. Clipped: {photo.measured.clipped_shadows_pct}% shadows, {photo.measured.clipped_highlights_pct}% highlights.</p>
        </Section>
        <Section title="Strengths"><ul className="list-disc space-y-1 pl-4 marker:text-dim">{analysis.strengths.map((s) => <li key={s}>{s}</li>)}</ul></Section>
        <Section title="Editing opportunities"><ul className="space-y-3">{analysis.editing_opportunities.map((o) => <li key={o.change}><p>{o.change}</p><p className="text-dim">{o.why}</p></li>)}</ul></Section>
        <div className="flex flex-wrap gap-2 pt-3"><button className="btn-main" onClick={onSearch}>Find references</button><button className="btn" onClick={onRun}>Analyse again</button></div>
      </>}
    </div>
  )
}

const SCORES: [string, string][] = [['lighting', 'Lighting'], ['composition', 'Composition'], ['environment', 'Environment'], ['palette', 'Palette'], ['mood', 'Mood'], ['genre', 'Genre'], ['grading', 'Grading']]

export function ReferencePanel({ reference: r, direction: d, own, busy, error, onRun, onAdjust }: { reference: Reference | null; direction: Direction | null; own: string[]; busy: boolean; error: string; onRun: () => void; onAdjust: () => void }) {
  if (!r) return <p className="text-dim">Add a reference to see how it was edited and what it would do to your photo.</p>
  const x = d?.reading
  return (
    <div>
      <Section title={x?.style_label || 'Reference'}>
        <img src={r.url} alt="Reference" className="mb-3 max-h-48 rounded-sm" />
        <div className="space-y-1"><Palette label="Yours" colours={own} /><Palette label="Reference" colours={r.measured.palette} /></div>
      </Section>
      {busy && <Busy>{hasAI() ? "Claude is reading the reference's edit, then the sliders are worked out for your photo. This can take a minute." : 'Measuring the reference and working out the sliders for your photo…'}</Busy>}
      {error && <Notice bad onRetry={onRun}>{error}</Notice>}
      {!d && !busy && !error && <button className="btn-main mb-4" onClick={onRun}>Apply this style to my photo</button>}
      {d && !busy && <>
        {d.ai_error && <div className="mb-4"><Notice onRetry={onRun}>This edit uses measured tone and colour only, without Claude's reading of the style. {d.ai_error}</Notice></div>}
        {x && <Section title="How it compares with your photo">
          <p className="mb-3">{x.comparison}</p>
          <dl className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-x-2 gap-y-1">{SCORES.map(([k, n]) => <div key={k} className="contents"><dt className="text-dim">{n}</dt><dd className="h-1 rounded bg-line"><div className="h-full rounded bg-powder" style={{ width: `${x.scores[k]}%` }} /></dd><dd className="text-right tabular-nums">{x.scores[k]}</dd></div>)}</dl>
        </Section>}
        {x && <Section title="How it appears to be edited">
          <p className="mb-3">{x.summary}</p>
          <dl className="space-y-2">{x.traits.map((t) => <div key={t.name}><dt>{t.name}</dt><dd className="text-dim">{t.evidence}</dd></div>)}</dl>
        </Section>}
        <Section title="What changed on your photo">
          <p className="mb-3">{d.report.closer_pct > 0 ? `Measured tone and colour are ${d.report.closer_pct}% closer to the reference than your original.` : 'Your photo already measured close to this look, so the changes are small.'}</p>
          {x && <p className="mb-3">{x.influence} {x.transfer_reason}</p>}
          <dl className="space-y-3">{d.report.explanations.map((e) => <div key={e.control}><dt className="flex justify-between gap-3"><span>{e.control}</span><span className="text-right text-powder tabular-nums">{e.value}</span></dt><dd className="text-dim">{e.why}</dd></div>)}</dl>
          <button className="btn mt-4" onClick={onAdjust}>Fine-tune the sliders</button>
        </Section>
        <Section title="What still differs">
          <ul className="list-disc space-y-1 pl-4 marker:text-dim">{[...d.report.differences, ...(x?.remaining_differences ?? [])].map((t) => <li key={t}>{t}</li>)}</ul>
          {!d.report.differences.length && !x && <p>Tone and colour now measure close to the reference. Subject and light direction stay your own.</p>}
        </Section>
      </>}
      {!PUBLIC && <PresetSearch key={r.id} />}
    </div>
  )
}

function PresetSearch() {
  const [about, setAbout] = useState(''), [state, setState] = useState<{ busy?: boolean; error?: string; hit?: PresetFind }>({})
  const go = async () => { setState({ busy: true }); try { setState({ hit: await findPreset(about) }) } catch (e) { setState({ error: (e as Error).message }) } }
  return (
    <Section title="Preset or LUT">
      <p>The edit is rebuilt from the picture, so it is an approximation of the look. No preset or LUT file is recovered.</p>
      <form className="mt-3" onSubmit={(e) => { e.preventDefault(); if (about.trim() && !state.busy) go() }}>
        <label htmlFor="about" className="text-dim">Know who took it? Check if they published how they edit.</label>
        <div className="mt-1 flex gap-2"><input id="about" className="field" value={about} onChange={(e) => setAbout(e.target.value)} placeholder="Photographer, title or link" /><button className="btn" disabled={!about.trim() || state.busy}>Check</button></div>
      </form>
      <div className="mt-3">
        {state.busy && <Busy>Searching the web…</Busy>}
        {state.error && <Notice bad>{state.error}</Notice>}
        {state.hit && <Notice>{state.hit.found ? <>Claude found a published {state.hit.kind || 'reference'}: {state.hit.name}. {state.hit.detail} <a className="link" href={state.hit.url} target="_blank" rel="noreferrer">Check the source</a>. It may not be the one used on this photo.</> : <>Nothing published was found. {state.hit.detail}</>}</Notice>}
      </div>
    </Section>
  )
}
