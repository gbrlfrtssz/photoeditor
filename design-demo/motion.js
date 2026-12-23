// Motion: a still photo moves through its own depth.
const MOTION0 = { move: 'left', distance: 55, secs: 3, sway: 25, depth: 100, wind: 0, shape: 'Original' }, motionOf = (p) => (p.motion ??= { ...MOTION0 })
const MOVES = [['still', 'Stand still'], ['forward', 'Walk in'], ['back', 'Step back'], ['left', 'Slide left'], ['right', 'Slide right'], ['up', 'Rise'], ['down', 'Sink'], ['around', 'Around it']], SHAPES = [['Original', 0], ['9:16', 9 / 16], ['4:5', 4 / 5], ['1:1', 1]]
const DEEP = `precision highp float;varying vec2 v;uniform sampler2D img,deep;uniform vec2 cover,at;uniform float zoom,push,depth,wind,time;
float D(vec2 u){return texture2D(deep,clamp(u,0.,1.)).r;}
void main(){vec2 b=(vec2(v.x,1.-v.y)-.5)*cover/zoom,u=b+.5;for(int i=0;i<7;i++){float d=mix(.45,D(u),depth);u=b*(1.-push*(d+.12))+.5+at*(d-.45);}
vec3 c=texture2D(img,u).rgb;float leaf=smoothstep(.02,.14,c.g-c.b)*smoothstep(-.12,.02,c.g-c.r+.08);vec2 w=vec2(sin(time*4.+u.y*22.+u.x*9.),cos(time*3.1+u.x*26.))*.0045*wind*leaf;u+=w;gl_FragColor=vec4(texture2D(img,clamp(u,0.,1.)).rgb,1.);}`
const deepCanvas = document.createElement('canvas'), DG = makeGL(deepCanvas, DEEP, ['img', 'deep'])
const flat = (() => { const c = document.createElement('canvas'); c.width = 2; c.height = 2; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 2); g.addColorStop(0, '#222'); g.addColorStop(1, '#ccc'); x.fillStyle = g; x.fillRect(0, 0, 2, 2); return c })()
/** The photo with its edit, at a size good for moving pictures. Redrawn only when the edit changes. */
function printed(p) { const k = JSON.stringify(p.e); if (p.printKey !== k) { p.printKey = k; const w = Math.min(1400, p.src.width), h = Math.round(w * p.src.height / p.src.width); dark.draw(p, p.src, w, h, p.e); p.print = p.print ?? document.createElement('canvas'); p.print.width = w; p.print.height = h; p.print.getContext('2d').drawImage(dark.canvas, 0, 0); p.printed = (p.printed ?? 0) + 1 } return p.print }
let deepKey = ''
function filmed(p, m, t, w, h) {
  if (!DG) return; const pic = printed(p), key = p.id + p.printed; if (key !== deepKey) { deepKey = key; DG.pic(0, pic); DG.pic(1, p.depth ?? flat) }
  const k = clamp(t / m.secs, 0, 1), e = k * k * (3 - 2 * k), s = (k + e) / 2, c = s * 2 - 1, d = m.distance / 100 * .075, step = m.sway / 100, a = Math.PI * 2 * t * 1.7, at = [Math.sin(a) * .0022 * step, Math.abs(Math.cos(a)) * -.0032 * step]; let push = 0
  if (m.move === 'left') at[0] -= c * d; if (m.move === 'right') at[0] += c * d; if (m.move === 'up') at[1] -= c * d; if (m.move === 'down') at[1] += c * d; if (m.move === 'forward') push = s * d * 3; if (m.move === 'back') push = (1 - s) * d * 3; if (m.move === 'around') { at[0] += Math.sin(s * Math.PI * 2) * d * .7; at[1] += Math.cos(s * Math.PI * 2) * d * .5 }
  DG.go(w, h); const r = pic.width / pic.height, b = w / h; if (r > b) DG.f2('cover', b / r, 1); else DG.f2('cover', 1, r / b)
  DG.f2('at', ...at); DG.f('zoom', 1.05 + d * 1.1); DG.f('push', push); DG.f('depth', p.depth ? m.depth / 100 : 0); DG.f('wind', m.wind / 60); DG.f('time', t); DG.draw(); return deepCanvas
}
const motionRatio = () => SHAPES.find(([n]) => n === motionOf(S.open).shape)[1] || S.open.src.width / S.open.src.height
let rolling = 0
const screen2 = document.createElement('canvas'); screen2.id = 'moving'; screen2.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:none'; $('#fit').append(screen2)
function moving() {
  cancelAnimationFrame(rolling); screen2.style.display = ''; const t0 = performance.now(); let last = 0
  const f = (t) => { if (S.space !== 'motion') { screen2.style.display = 'none'; return } if (t - last > 15 && S.open) { last = t; const m = motionOf(S.open), d = Math.min(1.5, devicePixelRatio || 1), w = Math.round(screen2.clientWidth * d), h = Math.round(screen2.clientHeight * d); if (w && h) { const c = filmed(S.open, m, calm ? m.secs / 2 : ((t - t0) / 1000) % (m.secs + .5), w, h); if (c) { if (screen2.width !== w || screen2.height !== h) { screen2.width = w; screen2.height = h } screen2.getContext('2d').drawImage(c, 0, 0) } } } rolling = requestAnimationFrame(f) }
  rolling = requestAnimationFrame(f)
}
/** Each movement is shown by the same little landscape, moving that way. */
const demoMove = (k) => { const go = { still: ['0 0', '0 0', 1, 1], forward: ['0 0', '0 0', 1, 1.28], back: ['0 0', '0 0', 1.28, 1], left: ['9 0', '-9 0', 1.15, 1.15], right: ['-9 0', '9 0', 1.15, 1.15], up: ['0 -7', '0 7', 1.15, 1.15], down: ['0 7', '0 -7', 1.15, 1.15], around: ['0 0', '0 0', 1.12, 1.12] }[k], part = (d, inner) => { const [ax, ay] = go[0].split(' ').map((v) => v * d), [bx, by] = go[1].split(' ').map((v) => v * d), s = (v) => 1 + (v - 1) * (.3 + d * .7), id = `m${k}${String(d).replace('.', '')}`; return k === 'around' ? `<style>@keyframes ${id}{0%,100%{transform:translate(${7 * d}px,0) scale(1.12)}25%{transform:translate(0,${5 * d}px) scale(1.12)}50%{transform:translate(${-7 * d}px,0) scale(1.12)}75%{transform:translate(0,${-5 * d}px) scale(1.12)}}</style><g style="animation:${id} 3.4s linear infinite;transform-origin:75px 50px">${inner}</g>` : `<style>@keyframes ${id}{from{transform:translate(${ax}px,${ay}px) scale(${s(go[2])})}to{transform:translate(${bx}px,${by}px) scale(${s(go[3])})}}</style><g style="animation:${id} 2.6s ease-in-out infinite alternate;transform-origin:75px 50px">${inner}</g>` }
  return `<svg viewBox="0 0 150 100" preserveAspectRatio="xMidYMid slice"><rect width="150" height="100" fill="#b3d1e8"/>${part(.15, '<circle cx="99" cy="34" r="11" fill="#fff"/>')}${part(.5, '<path d="M-30 72C24 50 39 44 56 46S90 72 111 66s24-10 70-8v60H-30z" fill="#6d92ab"/>')}${part(1.2, '<path d="M-40 90C45 72 82 78 105 84s33 4 85-2v50H-40z" fill="#33495a"/><path d="M34 92V64" stroke="#33495a" stroke-width="4"/><circle cx="34" cy="56" r="13" fill="#33495a"/>')}</svg>` }
function motionPanel() {
  const m = motionOf(S.open), box = $('#moves'), sh = $('#shapes')
  if (!box.children.length) { box.innerHTML = MOVES.map(([k, n]) => `<button role="radio" data-k="${k}">${demoMove(k)}<span>${n}</span></button>`).join(''); all('button', box).forEach((b) => b.onclick = () => { motionOf(S.open).move = b.dataset.k; motionPanel(); mark(b.firstChild); slide(b); moving() }) }
  if (!sh.children.length) { sh.innerHTML = SHAPES.map(([n, r]) => { const h = 70, w = r ? h * r : 105; return `<button role="radio" data-k="${n}"><svg viewBox="0 0 132 88"><svg x="${(132 - w) / 2}" y="9" width="${w}" height="${h}" viewBox="0 0 150 100" preserveAspectRatio="xMidYMid slice">${scene(...BLUE)}</svg></svg><span>${n === '9:16' ? '9:16, reel' : n}</span></button>` }).join(''); all('button', sh).forEach((b) => b.onclick = () => { motionOf(S.open).shape = b.dataset.k; motionPanel(); mark(b.firstChild); fit() }) }
  all('button', box).forEach((b) => b.setAttribute('aria-checked', b.dataset.k === m.move)); all('button', sh).forEach((b) => b.setAttribute('aria-checked', b.dataset.k === m.shape))
  if (!S.open.depth && !S.open.warned) { S.open.warned = true; say('The demo knows the depth of its sample photos. Yours moves flat here.') }
}
