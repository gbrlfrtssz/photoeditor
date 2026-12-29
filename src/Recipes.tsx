import { useState } from 'react'
import { Frame } from './Looks'
import { IconButton } from './chrome'
import { Notice, Section } from './ui'
import { Slider } from './Adjust'
import { filmName, GRAIN, recipeConfig, recipeGrain, RECIPES, SIMS, type Recipe } from './recipeData'

const sg = (v: number) => (v > 0 ? '+' : '') + v
const NOT_ON_IV = ['nostalgic-neg', 'reala-ace']

const Card = ({ recipe: r, photo, film, on, onPick }: { recipe: Recipe; photo: string; film: string | null; on: boolean; onPick: () => void }) => (
  <button className="block w-full text-left" aria-pressed={on} onClick={onPick}>
    <Frame photo={photo} id={'r:' + r.name} config={() => recipeConfig(r, film)} on={on} />
    <span className="mt-2 block truncate font-medium">{r.name}</span>
    {r.url && <span className="narrow block truncate text-dim">{filmName(r.film)}</span>}
  </button>
)

export default function Recipes({ photo, film, active, onPick, onShow, thing = 'photo' }: { thing?: string; photo: string; film: string | null; active: string; onPick: (r: Recipe) => void; onShow: () => void }) {
  const [find, setFind] = useState('')
  const all = [...RECIPES, ...SIMS].filter((r) => `${r.name} ${filmName(r.film)}`.toLowerCase().includes(find.trim().toLowerCase()))
  const chosen = active.startsWith('r:') ? active.slice(2) : ''
  return (
    <section className="layer rise" aria-label="Film recipes">
      <div className="top">
        <h2>Film recipes</h2>
        <input id="find-recipe" type="search" className="find" aria-label="Find a recipe" placeholder="Find a film, such as Portra" value={find} onChange={(e) => setFind(e.target.value)} />
        <IconButton icon="close" label="Close film recipes" onClick={onShow} />
      </div>
      <div className="body">
        {film && film !== 'provia' && <div className="mt-3"><Notice>This photo was shot in {filmName(film)}. Recipes that use {filmName(film)} fit it directly. The others were matched to Provia photos, so here they stack on top of the look already in the picture and can come out stronger.</Notice></div>}
        {[...new Set(all.map((r) => r.group))].map((g) => (
          <section key={g} className="mt-6">
            <h3 className="mb-3">{g}</h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-x-3.5 gap-y-5 min-[112.5rem]:grid-cols-[repeat(auto-fill,minmax(210px,1fr))]">{all.filter((r) => r.group === g).map((r) => <Card key={r.name} recipe={r} photo={photo} film={film} on={r.name === chosen} onPick={() => onPick(r)} />)}</div>
          </section>
        ))}
        {!all.length && <p className="mt-6">No recipe matches “{find}”.</p>}
        <p className="mt-10 max-w-prose text-dim">Recipe settings were published on <a className="link" href="https://fujixweekly.com" target="_blank" rel="noreferrer">Fuji X Weekly</a> by Ritchie Roesch and contributors; each recipe links to its page. Simulation colours are derived from <a className="link" href="https://github.com/abpy/FujifilmCameraProfiles" target="_blank" rel="noreferrer">abpy/FujifilmCameraProfiles</a> (<a className="link" href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">CC BY-NC-SA 4.0</a>). Film and simulation names belong to their owners. This page is not affiliated with Fujifilm or Kodak.</p>
      </div>
      {chosen ? <div className="foot"><span className="truncate">{chosen}</span><button className="btn-main shrink-0" onClick={onShow}>See it on the {thing}</button></div> : <span />}
    </section>
  )
}

export function RecipePanel({ recipe: r, shotOn, grain, onGrain, onAdjust }: { recipe: Recipe; shotOn: string | null; grain: number; onGrain: (v: number) => void; onAdjust: () => void }) {
  const rows: [string, string][] = [['Film simulation', filmName(r.film)], ['Dynamic range', r.dr], ['Grain effect', r.grain || 'See source'], ['Color Chrome effect', r.cc || 'See source'], ['Color Chrome FX Blue', r.ccb || 'See source'],
    ['White balance', r.wb], ['WB shift', `${sg(r.r)} red, ${sg(r.b)} blue`], ['Highlight', sg(r.hi)], ['Shadow', sg(r.sh)], ...(/^(acros|mono)/.test(r.film) ? [] : [['Color', sg(r.col)] as [string, string]]), ['Sharpness', sg(r.sharp)], ['Clarity', sg(r.cl)], ['Exposure compensation', r.exp || 'See source']]
  return (
    <div>
      <Section title={r.name}>
        {r.url ? <a className="link" href={r.url} target="_blank" rel="noreferrer">Read the recipe on Fuji X Weekly</a> : <p className="text-dim">One of Fujifilm's own simulations, with no other settings.</p>}
        {shotOn && shotOn === r.film && <div className="mt-3"><Notice>Your photo was already shot in {filmName(r.film)}, so only the other settings were added.</Notice></div>}
        <button className="btn mt-3" onClick={onAdjust}>Fine-tune the sliders</button>
      </Section>
      <Section title="Film grain">
        {recipeGrain(r) ? <><Slider label="Grain strength" value={grain} min={0} max={100} reset={GRAIN} onChange={onGrain} />
          <p className="mt-1 text-dim">0 is clean and 100 is the full grain of the recipe. Your setting stays for every recipe you choose.</p></> : <p className="text-dim">This recipe has no grain. You can add some in Finish.</p>}
      </Section>
      {r.url && <Section title="Settings for your camera">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-dim">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl>
      </Section>}
      {NOT_ON_IV.includes(r.film) && <p className="mb-4">The X-T30 II does not have this simulation, so you can use it here but not in that camera.</p>}
      {r.url && <Section title="How close it is">
        <p>The conversion to sliders was fitted to pictures a Fujifilm camera made with 50 recipes, so it lands near the camera, not exactly on it. White balance in Kelvin or by light type is estimated for a daylight photo. Dynamic range, sharpness and exposure compensation are not applied, because they belong to the moment of shooting.</p>
      </Section>}
    </div>
  )
}
