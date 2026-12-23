import { useEffect, useState } from 'react'
import { calm, Mark } from './pencil'

/* The drawings: one small landscape goes through every step. They are strings because they are only ever shown, never changed. */
type Tone = string[]
const scene = ([sky, sun, far, near]: Tone, x = 0, w = 150) => `<g transform="translate(${x} 0)"><rect width="${w}" height="100" fill="${sky}"/><circle class="sun" cx="${w * .66}" cy="36" r="11" fill="${sun}"/><path d="M0 72C${w * .16} 50 ${w * .26} 44 ${w * .37} 46S${w * .6} 72 ${w * .74} 66 ${w * .9} 56 ${w} 58V100H0z" fill="${far}"/><path d="M0 88C${w * .3} 72 ${w * .55} 78 ${w * .7} 84S${w * .92} 88 ${w} 82V100H0z" fill="${near}"/></g>`
const BLUE = ['#b3d1e8', '#fff', '#6d92ab', '#33495a'], SAND = ['#e9c9a0', '#fff6e4', '#b07f55', '#5b3a2a'], GREY = ['#d9d9d9', '#fff', '#8b8b8b', '#3b3b3b'], LEAF = ['#9fc4b4', '#fdf3cf', '#4f8574', '#21443d'], ROSE = ['#e3b3ab', '#fff1ea', '#a06a72', '#4a3040']
const mini = (x: number, y: number, r: number, c: string, t: Tone) => `<g transform="translate(${x} ${y}) rotate(${r})"><g class="drop ${c}"><rect x="-30" y="-20" width="60" height="40" fill="#fff"/><svg x="-27" y="-17" width="54" height="34" viewBox="0 0 150 100" preserveAspectRatio="none">${scene(t)}</svg></g></g>`
const pile = mini(52, 46, -11, '', ['#8fb2cc', '#fff', '#54788f', '#2b3f4d']) + mini(96, 48, 8, 'b', ['#d8e6f0', '#fff', '#8ea9bb', '#4a606f']) + mini(76, 62, -2, 'c', BLUE)
export const EDIT_STEPS: [string, string][] = [['Open photos', pile],
  ['Choose a look', `<g class="belt">${[BLUE, SAND, GREY, LEAF, ROSE].map((c, i) => `<svg x="${4 + i * 49}" y="8" width="46" height="84" viewBox="0 0 80 100" preserveAspectRatio="xMidYMid slice">${scene(c, 0, 80)}</svg>`).join('')}</g>`],
  ['Fine-tune', `<svg x="8" y="8" width="134" height="64" viewBox="0 0 150 72" preserveAspectRatio="xMidYMid slice"><rect width="150" height="100" fill="#46606f"/><rect class="dawn" width="150" height="100" fill="#b3d1e8"/><circle class="sun" cx="98" cy="30" r="11" fill="#fff"/><path d="M0 64C24 42 39 36 56 38S90 64 111 58s24-10 39-8v50H0z" fill="#54788f"/></svg><path d="M22 86h106" stroke="#7d7d7d" stroke-width="1.200"/><path d="M75 82v8" stroke="#7d7d7d" stroke-width="1.200"/><circle class="knob" cx="106" cy="86" r="4.500" fill="#fff"/>`],
  ['Export', `<svg x="0" y="26" width="150" height="74" viewBox="0 26 150 74"><g class="print"><rect x="38" y="16" width="74" height="70" fill="#fff"/><svg x="43" y="21" width="64" height="48" viewBox="0 0 150 100" preserveAspectRatio="xMidYMid slice">${scene(SAND)}</svg></g></svg><rect x="24" y="18" width="102" height="9" rx="4.500" fill="#6d92ab"/><path d="M32 22.500h86" stroke="#131313" stroke-width="2" stroke-linecap="round"/>`]]
export const REEL_STEPS: [string, string][] = [['Your photos', pile],
  ['Cut to the beat', `<path d="M10 82h130" stroke="#7d7d7d"/>${[22, 46, 30, 58, 26, 50, 36, 62, 28, 44, 20].map((h, i) => `<rect class="beat" style="animation-delay:${i % 4 ? -0.3 - i * 0.05 : 0}s" x="${14 + i * 11.5}" y="${82 - h}" width="7" height="${h}" rx="1" fill="${i % 4 ? '#6d92ab' : '#b3d1e8'}"/>`).join('')}`],
  ['A reel, ready to post', `<svg x="50" y="6" width="50" height="88" viewBox="0 0 50 88"><g class="slides">${[BLUE, SAND, ROSE, BLUE].map((c, i) => `<svg x="${i * 50}" width="50" height="88" viewBox="0 0 57 100" preserveAspectRatio="xMidYMid slice">${scene(c, 0, 57)}</svg>`).join('')}</g></svg><rect x="50" y="6" width="50" height="88" rx="4" fill="none" stroke="#fff" stroke-width="2"/>`]]

/** Each camera move is shown by the same landscape, moving that way. */
export const moveArt = (k: string) => { const go = ({ still: ['0 0', '0 0', 1, 1], forward: ['0 0', '0 0', 1, 1.28], back: ['0 0', '0 0', 1.28, 1], left: ['9 0', '-9 0', 1.15, 1.15], right: ['-9 0', '9 0', 1.15, 1.15], up: ['0 -7', '0 7', 1.15, 1.15], down: ['0 7', '0 -7', 1.15, 1.15], backleft: ['-6 0', '9 0', 1.28, 1.05] } as unknown as Record<string, [string, string, number, number]>)[k], part = (d: number, inner: string) => { const at = (t: string) => t.split(' ').map((v) => Number(v) * d), [ax, ay] = at(go[0]), [bx, by] = at(go[1]), s = (v: number) => 1 + (v - 1) * (.3 + d * .7), id = `m${k}${String(d).replace('.', '')}`; return `<style>@keyframes ${id}{from{transform:translate(${ax}px,${ay}px) scale(${s(go[2])})}to{transform:translate(${bx}px,${by}px) scale(${s(go[3])})}}</style><g style="animation:${id} 2.6s ease-in-out infinite alternate;transform-origin:75px 50px">${inner}</g>` }
  return `<rect width="150" height="100" fill="#b3d1e8"/>${part(.15, '<circle cx="99" cy="34" r="11" fill="#fff"/>')}${part(.5, '<path d="M-30 72C24 50 39 44 56 46S90 72 111 66s24-10 70-8v60H-30z" fill="#6d92ab"/>')}${part(1.2, '<path d="M-40 90C45 72 82 78 105 84s33 4 85-2v50H-40z" fill="#33495a"/><path d="M34 92V64" stroke="#33495a" stroke-width="4"/><circle cx="34" cy="56" r="13" fill="#33495a"/>')}` }
/** The shape of a frame, with the landscape in it. */
export const frameArt = (ratio: number) => { const h = ratio > 1.4 ? 105 / ratio : 70, w = h * ratio; return `<svg x="${(150 - w * 1.13) / 2}" y="${(100 - h * 1.13) / 2}" width="${w * 1.13}" height="${h * 1.13}" viewBox="0 0 150 100" preserveAspectRatio="xMidYMid slice">${scene(BLUE)}</svg>` }

export const Art = ({ draw }: { draw: string }) => <svg className="art" viewBox="0 0 150 100" preserveAspectRatio="xMidYMid slice" aria-hidden dangerouslySetInnerHTML={{ __html: draw }} />

/** The steps of a workspace, played one after the other. The pencil sits on the one that moves. */
export function Steps({ steps, still }: { steps: [string, string][]; still?: boolean }) {
  const [at, setAt] = useState(0)
  useEffect(() => { if (still || calm()) return; const t = setTimeout(() => setAt((at + 1) % steps.length), 3000); return () => clearTimeout(t) }, [at, still, steps.length])
  return (
    <ol className={`steps ${steps.length === 3 ? 'three' : ''}`}>
      {steps.map(([n, d], i) => <li key={n} className={i === at ? 'on' : ''} onPointerEnter={() => setAt(i)}><span className="relative block"><Art draw={d} />{i === at && <Mark />}</span><p>{i + 1}. {n}</p></li>)}
    </ol>
  )
}
