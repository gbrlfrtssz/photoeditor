{
const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)], clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, { looks: FILMS, lut: LUT, photos: SAMPLES } = window.DATA
const LOOKS = ['Original', ...FILMS]
const TABS = { Looks: null, Light: [['exposure', 'Exposure'], ['contrast', 'Contrast'], ['highlights', 'Highlights'], ['shadows', 'Shadows']], Colour: [['warmth', 'Warmth'], ['tint', 'Tint'], ['saturation', 'Saturation'], ['vibrance', 'Vibrance']], Finish: [['grain', 'Grain'], ['vignette', 'Vignette'], ['fade', 'Fade']] }
const KEYS = Object.values(TABS).flatMap((t) => t || []), one = (k) => ['grain', 'fade'].includes(k) // these only go up
const blank = () => Object.fromEntries(KEYS.map(([k]) => [k, 0]))

// ---------- drawings: one landscape goes through all four steps ----------
const scene = (sky, sun, far, near, x = 0, w = 150) => `<g transform="translate(${x} 0)"><rect width="${w}" height="100" fill="${sky}"/><circle class="sun" cx="${w * .66}" cy="36" r="11" fill="${sun}"/><path d="M0 72C${w * .16} 50 ${w * .26} 44 ${w * .37} 46S${w * .6} 72 ${w * .74} 66 ${w * .9} 56 ${w} 58V100H0z" fill="${far}"/><path d="M0 88C${w * .3} 72 ${w * .55} 78 ${w * .7} 84S${w * .92} 88 ${w} 82V100H0z" fill="${near}"/></g>`
const mini = (x, y, r, c, sky, sun, far, near) => `<g transform="translate(${x} ${y}) rotate(${r})"><g class="drop ${c}"><rect x="-30" y="-20" width="60" height="40" fill="#fff"/><svg x="-27" y="-17" width="54" height="34" viewBox="0 0 150 100" preserveAspectRatio="none">${scene(sky, sun, far, near)}</svg></g></g>`
const ART = [
  ['Open photos', mini(52, 46, -11, '', '#8fb2cc', '#fff', '#54788f', '#2b3f4d') + mini(96, 48, 8, 'b', '#d8e6f0', '#fff', '#8ea9bb', '#4a606f') + mini(76, 62, -2, 'c', '#b3d1e8', '#fff', '#6d92ab', '#33495a')],
  ['Choose a look', `<g class="belt">${[['#b3d1e8', '#fff', '#6d92ab', '#33495a'], ['#e9c9a0', '#fff6e4', '#b07f55', '#5b3a2a'], ['#d9d9d9', '#fff', '#8b8b8b', '#3b3b3b'], ['#9fc4b4', '#fdf3cf', '#4f8574', '#21443d'], ['#e3b3ab', '#fff1ea', '#a06a72', '#4a3040']].map((c, i) => `<svg x="${4 + i * 49}" y="8" width="46" height="84" viewBox="0 0 80 100" preserveAspectRatio="xMidYMid slice">${scene(...c, 0, 80)}</svg>`).join('')}</g>`],
  ['Fine-tune', `<svg x="8" y="8" width="134" height="64" viewBox="0 0 150 72" preserveAspectRatio="xMidYMid slice"><rect width="150" height="100" fill="#46606f"/><rect class="dawn" width="150" height="100" fill="#b3d1e8"/><circle class="sun" cx="98" cy="30" r="11" fill="#fff"/><path d="M0 64C24 42 39 36 56 38S90 64 111 58s24-10 39-8v50H0z" fill="#54788f"/></svg><path d="M22 86h106" stroke="#7d7d7d" stroke-width="1.200"/><path d="M75 82v8" stroke="#7d7d7d" stroke-width="1.200"/><circle class="knob" cx="106" cy="86" r="4.500" fill="#fff"/>`],
  ['Export', `<svg x="0" y="26" width="150" height="74" viewBox="0 26 150 74"><g class="print"><rect x="38" y="16" width="74" height="70" fill="#fff"/><svg x="43" y="21" width="64" height="48" viewBox="0 0 150 100" preserveAspectRatio="xMidYMid slice">${scene('#e9c9a0', '#fff6e4', '#b07f55', '#5b3a2a')}</svg></g></svg><rect x="24" y="18" width="102" height="9" rx="4.500" fill="#6d92ab"/><path d="M32 22.500h86" stroke="#131313" stroke-width="2" stroke-linecap="round"/>`],
]
$('#steps').innerHTML = ART.map(([n, d], i) => `<li><svg class="art" viewBox="0 0 150 100" aria-hidden="true">${d}</svg><p>${i + 1}. ${n}</p></li>`).join('')

// ---------- the pencil: one mark that goes to the last thing chosen ----------
const pencil = $('#pencil'), stroke = pencil.querySelector('path'), pen = { target: null, x: 0, y: 0, w: 0, h: 0, moving: 0 }
const spot = () => { const el = pen.target; if (!el?.isConnected) return null; const r = el.getBoundingClientRect(); if (!r.width) return null; const p = Math.max(3, r.width * .02); return { x: r.left - p, y: r.top - p, w: r.width + 2 * p, h: r.height + 2 * p, r } }
const place = (s) => { pencil.style.transform = `translate(${s.x}px,${s.y}px)`; pencil.style.width = s.w + 'px'; pencil.style.height = s.h + 'px'; Object.assign(pen, { x: s.x, y: s.y, w: s.w, h: s.h }) }
function mark(el) {
  if (pen.target === el) return
  const had = pen.target && pencil.style.opacity === '1', from = { x: pen.x, y: pen.y, w: pen.w, h: pen.h }
  pen.target = el
  const id = ++pen.moving, t0 = performance.now()
  if (!spot()) return void (pencil.style.opacity = 0)
  pencil.style.opacity = 1
  if (calm) return follow()
  const far = !had
  const step = (t) => {
    if (id !== pen.moving) return
    const to = spot(); if (!to) return
    const k = clamp((t - t0) / 460, 0, 1), e = 1 - (1 - k) ** 4, mix = (a) => far ? to[a] : from[a] + (to[a] - from[a]) * e
    place({ x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h') })
    // The line lifts as it travels and is drawn again where it lands.
    const drawn = far ? e : k < .35 ? 1 - k / .35 * .8 : .2 + .8 * ((k - .35) / .65)
    stroke.style.strokeDasharray = `${drawn} 1`
    if (k < 1) requestAnimationFrame(step); else stroke.style.strokeDasharray = ''
  }
  requestAnimationFrame(step)
}
/** Keeps the mark on its frame while things scroll, and hides it when that frame is scrolled out of its strip. */
function follow() {
  const s = spot()
  if (!s) { pencil.style.opacity = 0; return }
  const box = pen.target.closest('#looks,#roll')?.getBoundingClientRect(), out = box && (s.r.left + s.w / 2 < box.left || s.r.right - s.w / 2 > box.right || s.r.top + s.h / 2 < box.top || s.r.bottom - s.h / 2 > box.bottom)
  pencil.style.opacity = out ? 0 : 1
  place(s)
}
addEventListener('scroll', () => { pen.moving++; stroke.style.strokeDasharray = ''; follow() }, true)
addEventListener('resize', () => { fit(); follow() })

// ---------- start screen ----------
const steps = all('#steps li'), start = $('#start')
let at = -1, clock = 0
const play = (i) => { at = i; steps.forEach((s, k) => s.classList.toggle('on', k === i)); mark(steps[i].querySelector('svg')); clearTimeout(clock); if (!calm) clock = setTimeout(() => play((i + 1) % 4), 3000) }
steps.forEach((s, i) => s.addEventListener('pointerenter', () => at !== i && play(i)))
all('[data-bg]').forEach((b) => b.onclick = () => { start.classList.toggle('black', b.dataset.bg === 'black'); all('[data-bg]').forEach((x) => x.setAttribute('aria-pressed', x === b)) })

// ---------- picture engine: the real film recipes as colour tables, plus live controls ----------
const VERT = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}'
const FRAG = `precision highp float;varying vec2 v;uniform sampler2D img,lut;uniform float A,B,wipe,rows,raw,seed;uniform vec2 cover,px;uniform float exposure,contrast,highlights,shadows,warmth,tint,saturation,vibrance,grain,vignette,fade;
vec3 film(vec3 c,float r){if(r<.5)return c;c=clamp(c,0.,1.)*31.;float b=floor(c.b),f=c.b-b;float y=((r-1.)*32.+c.g+.5)/(rows*32.);vec3 a=texture2D(lut,vec2((b*32.+c.r+.5)/1024.,y)).rgb,d=texture2D(lut,vec2((min(b+1.,31.)*32.+c.r+.5)/1024.,y)).rgb;return mix(a,d,f);}
float rnd(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233))+seed)*43758.5453);}
void main(){vec2 u=(vec2(v.x,1.-v.y)-.5)*cover+.5;vec3 c=texture2D(img,u).rgb;if(raw>.5){gl_FragColor=vec4(c,1.);return;}
c=pow(c,vec3(2.2));c*=exp2(exposure*2.);c*=vec3(1.+warmth*.22,1.-tint*.12,1.-warmth*.24);c=pow(max(c,0.),vec3(1./2.2));
float l=dot(c,vec3(.299,.587,.114));c+=shadows*.32*c*pow(1.-clamp(l,0.,1.),2.)*2.;c+=highlights*.3*smoothstep(.35,1.,l)*(highlights>0.?(1.-c*.5):c);
c=clamp(c,0.,1.);vec3 s=c*c*(3.-2.*c);c=contrast>0.?mix(c,s,contrast*.9):mix(c,vec3(.5)+(c-.5)*.45,-contrast*.8);
l=dot(c,vec3(.299,.587,.114));float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b));c=mix(vec3(l),c,1.+saturation+vibrance*(1.-(mx-mn))*.8);
float k=smoothstep(wipe*1.16-.16,wipe*1.16,v.x);c=mix(film(c,B),film(c,A),k);
c=mix(c,c*.82+.12,fade);vec2 q=v-.5;c*=1.+vignette*dot(q,q)*1.7;
vec2 g=floor(gl_FragCoord.xy/px);c+=(rnd(g)+rnd(g+7.)-1.)*grain*.2*(1.-abs(l-.45));gl_FragColor=vec4(c,1.);}`
class Lab {
  constructor(canvas) {
    const g = this.g = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false }); this.canvas = canvas
    if (!g) return
    const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) console.error(g.getShaderInfoLog(o)); return o }
    const p = this.p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, VERT)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FRAG)); g.linkProgram(p); g.useProgram(p)
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.bindAttribLocation(p, 0, 'p'); g.vertexAttribPointer(g.getAttribLocation(p, 'p'), 2, g.FLOAT, false, 0, 0)
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE)
    this.tex = [0, 1].map((i) => { const t = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); return t })
    this.set('lut', 1, true); this.set('rows', FILMS.length); this.at = {}
  }
  set(n, v, int) { const l = this.g.getUniformLocation(this.p, n); if (int) this.g.uniform1i(l, v); else if (v.length) this.g.uniform2f(l, ...v); else this.g.uniform1f(l, v) }
  load(unit, src) { const g = this.g; g.activeTexture(g.TEXTURE0 + unit); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, src) }
  draw(src, w, h, look, adj, o = {}) {
    if (!this.g) return
    if (this.src !== src) { this.load(0, src); this.src = src }
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h }
    this.g.viewport(0, 0, w, h)
    const a = src.width / src.height, b = w / h
    this.set('cover', a > b ? [b / a, 1] : [1, a / b]); this.set('px', o.px ? [o.px, o.px] : [1, 1]); this.set('A', o.from ?? look); this.set('B', look); this.set('wipe', o.wipe ?? 1); this.set('raw', o.raw ? 1 : 0)
    for (const [k] of KEYS) this.set(k, adj[k] / 100 * (k === 'exposure' ? 1 : k === 'saturation' ? 1 : 1))
    this.g.drawArrays(this.g.TRIANGLES, 0, 3)
  }
}
const lab = new Lab($('#view')), darkroom = new Lab(document.createElement('canvas'))
const small = (ctx, p, look, adj) => { const { width: w, height: h } = ctx.canvas; darkroom.draw(p.small, w, h, look, { ...adj, grain: 0 }); ctx.drawImage(darkroom.canvas, 0, 0) }

// ---------- photos ----------
const picture = (url) => new Promise((yes, no) => { const i = new Image(); i.onload = () => yes(i); i.onerror = no; i.src = url })
const shrink = (img, long) => { const s = Math.min(1, long / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); return c }
let photos = [], open = null, tab = 'Looks', knob = 'exposure', wipe = 1, from = 0, peek = false, queued = false
async function add(list) {
  const fresh = []
  let bad = 0
  for (const [name, url] of list) { try { const img = await picture(url); fresh.push({ name, src: shrink(img, 2400), small: shrink(img, 420), url, look: 0, adj: blank(), past: [] }) } catch { bad++ } }
  if (bad) $('#msg').textContent = `${bad === 1 ? 'One file' : bad + ' files'} could not be opened. Use JPG, PNG or WebP here.`
  if (!fresh.length) return
  photos.push(...fresh); rolls()
  if (!start.hidden) enter(fresh[0]); else show(fresh[0])
}
const files = (f) => add([...f].map((x) => [x.name, URL.createObjectURL(x)]))
$('#pick').onclick = () => $('#file').click()
$('#try').onclick = () => { if (!photos.length) add(SAMPLES); else enter(photos[0]) }
$('#file').onchange = (e) => { files(e.target.files); e.target.value = '' }
addEventListener('dragover', (e) => { e.preventDefault(); start.classList.add('over'); if (!start.hidden && at !== 0) play(0) })
addEventListener('dragleave', (e) => { if (!e.relatedTarget) start.classList.remove('over') })
addEventListener('drop', (e) => { e.preventDefault(); start.classList.remove('over'); if (e.dataTransfer.files.length) files(e.dataTransfer.files) })

/** The first drawing becomes the photo: it grows out of the frame while the blue rolls up. */
async function enter(p) {
  clearTimeout(clock); $('#edit').inert = false
  open = null; show(p, true)
  const a = steps[0].querySelector('svg').getBoundingClientRect(), b = $('#view').getBoundingClientRect()
  if (!calm) {
    const f = new Image(); f.id = 'fly'; f.src = p.url; await f.decode().catch(() => {}); document.body.append(f)
    const box = (r) => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }), o = { duration: 760, easing: 'cubic-bezier(.65,0,.15,1)', fill: 'both' }
    pencil.style.opacity = 0; pen.target = null
    start.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], o)
    await f.animate([box(a), box(b)], o).finished
    f.remove(); start.getAnimations().forEach((x) => x.cancel())
  }
  start.hidden = true
  mark($('#roll [aria-current=true]'))
  setTimeout(() => open === p && mark($('#looks [aria-pressed=true] canvas')), calm ? 0 : 900)
}
$('#home').onclick = () => { start.hidden = false; $('#edit').inert = true; pen.target = null; if (!calm) start.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 560, easing: 'cubic-bezier(.65,0,.15,1)' }); setTimeout(() => play(0), calm ? 0 : 420) }

function fit() {
  if (!open) return
  const s = $('#stage'), c = getComputedStyle(s), w = s.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), h = s.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom), a = open.src.width / open.src.height, W = Math.max(40, Math.min(w, h * a)), v = $('#view')
  v.style.width = W + 'px'; v.style.height = W / a + 'px'
  paint(); dial()
}
new ResizeObserver(() => fit()).observe($('#stage'))
function paint() {
  if (queued || !open) return
  queued = true
  requestAnimationFrame(() => { queued = false; const v = $('#view'), d = Math.min(2, devicePixelRatio || 1); lab.draw(open.src, Math.round(v.clientWidth * d), Math.round(v.clientHeight * d), open.look, open.adj, { from, wipe, raw: peek, px: d }) })
}
function show(p, quiet) {
  if (open === p) return
  const dir = photos.indexOf(p) > photos.indexOf(open) ? 1 : -1, v = $('#view'), was = open
  const swap = () => {
    open = p; wipe = 1; from = p.look
    $('#name').textContent = p.name; $('#undo').disabled = !p.past.length
    all('#roll .cell button').forEach((b, i) => b.setAttribute('aria-current', photos[i] === p))
    fit(); strip(); controls()
  }
  if (!was || quiet || calm) { swap(); if (!quiet) mark($('#roll [aria-current=true]')); return }
  v.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-28 * dir}px)` }], { duration: 130, easing: 'ease-in', fill: 'forwards' }).finished.then((a) => { swap(); a.cancel(); v.animate([{ opacity: 0, transform: `translateY(${34 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }); const c = $('#roll [aria-current=true]'); c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); mark(c) })
}
function rolls() {
  $('#roll').innerHTML = photos.map((_, i) => `<div class="cell"><button aria-label="Photo ${i + 1}"><canvas width="156" height="104"></canvas></button></div>`).join('') + '<button class="txt" id="all">Apply look to all</button><button class="txt" id="plus">Add photos</button>'
  all('#roll .cell button').forEach((b, i) => { b.title = photos[i].name; b.onclick = () => show(photos[i]); little(i) })
  $('#plus').onclick = () => $('#file').click()
  $('#all').onclick = () => {
    const others = photos.filter((p) => p !== open); if (!others.length) return
    others.forEach((p) => { keep(p); p.look = open.look; p.adj = { ...open.adj } })
    // The look runs down the strip, one frame after the other.
    all('#roll .cell button').forEach((b, i) => { if (photos[i] !== open) setTimeout(() => { little(i); if (!calm) b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.09)' }, { transform: 'scale(1)' }], { duration: 340, easing: 'ease-out' }) }, calm ? 0 : 70 * i) })
    say(`Applied to ${others.length} ${others.length === 1 ? 'photo' : 'photos'}`)
  }
}
const little = (i) => { const c = all('#roll .cell canvas')[i]; if (c) small(c.getContext('2d'), photos[i], photos[i].look, photos[i].adj) }

// ---------- edits ----------
const keep = (p) => { p.past.push([p.look, { ...p.adj }]); if (p.past.length > 60) p.past.shift(); if (p === open) $('#undo').disabled = false }
let settle = 0
const changed = () => { paint(); dial(); values(); clearTimeout(settle); settle = setTimeout(() => { little(photos.indexOf(open)); names() }, 120) }
$('#undo').onclick = () => { const s = open?.past.pop(); if (!s) return; from = open.look; [open.look, open.adj] = s; $('#undo').disabled = !open.past.length; develop(); strip(true); changed(); say('Undone') }
let run = 0
/** The new look sweeps across the photo. */
function develop() { const id = ++run, t0 = performance.now(); if (calm) { wipe = 1; return paint() } const f = (t) => { if (id !== run) return; const k = clamp((t - t0) / 620, 0, 1); wipe = k < .5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2; paint(); if (k < 1) requestAnimationFrame(f) }; wipe = 0; requestAnimationFrame(f) }
function strip(keepMark) {
  const box = $('#looks')
  if (!box.children.length) { box.innerHTML = LOOKS.map((n) => `<button><canvas width="264" height="176"></canvas><span>${n}</span></button>`).join(''); [...box.children].forEach((b, i) => b.onclick = () => choose(i)) }
  ;[...box.children].forEach((b, i) => { b.setAttribute('aria-pressed', i === open.look); if (box.of !== open) small(b.firstChild.getContext('2d'), open, i, blank()) })
  box.of = open
  if (keepMark && tab === 'Looks') mark(box.children[open.look].firstChild)
}
function choose(i) {
  const el = $('#looks').children[i]
  if (i !== open.look) { keep(open); from = open.look; open.look = i; develop(); changed() }
  strip(true)
  const b = $('#looks'), r = el.getBoundingClientRect(), q = b.getBoundingClientRect()
  if (r.left < q.left + 30 || r.right > q.right - 60) b.scrollBy({ left: r.left - q.left - q.width / 2 + r.width / 2, behavior: calm ? 'auto' : 'smooth' })
}
$('#tabs').innerHTML = Object.keys(TABS).map((t) => `<button>${t}</button>`).join('')
all('#tabs button').forEach((b) => b.onclick = () => { tab = b.textContent; if (TABS[tab]) knob = TABS[tab][0][0]; controls(); if (tab === 'Looks') mark($('#looks [aria-pressed=true] canvas')); else mark($('#roll [aria-current=true]')) })
function controls() {
  all('#tabs button').forEach((b) => b.setAttribute('aria-pressed', b.textContent === tab))
  $('#looks').hidden = tab !== 'Looks'; $('#ring').hidden = tab === 'Looks'
  names(); dial(); values()
}
function names() { const t = TABS[tab]; if (!t || !open) return; $('#names').innerHTML = t.map(([k, n]) => `<button data-k="${k}" aria-pressed="${k === knob}">${n}${open.adj[k] ? '<i></i>' : ''}</button>`).join(''); all('#names button').forEach((b) => b.onclick = () => { knob = b.dataset.k; names(); dial() }) }

// ---------- the lens ring ----------
const ring = $('#dial'), text = (k, v) => k === 'exposure' ? (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.abs(v) / 50).toFixed(1) : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v))
let shown = null // the ring eases to a new position when another control is chosen
function dial() {
  if (!open || $('#ring').hidden) return
  const v = open.adj[knob]
  ring.setAttribute('aria-label', KEYS.find(([k]) => k === knob)[1]); ring.setAttribute('aria-valuenow', Math.round(v)); ring.setAttribute('aria-valuetext', text(knob, v))
  const w = ring.clientWidth, h = ring.clientHeight, d = Math.min(2, devicePixelRatio || 1), x = ring.getContext('2d')
  if (!w) return
  if (ring.width !== w * d) { ring.width = w * d; ring.height = h * d }
  if (shown === null || calm || held || spin) shown = v; else { shown += (v - shown) * .24; if (Math.abs(v - shown) > .15) requestAnimationFrame(dial); else shown = v }
  x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h)
  const R = Math.min(w / 2, 430), cx = w / 2, step = .031, base = 50
  // Marks sit on a cylinder, so they close up and fade towards its sides.
  for (let t = one(knob) ? 0 : -100; t <= 100; t += 2) {
    const a = (t - shown) * step; if (Math.abs(a) > 1.5) continue
    const px = cx + R * Math.sin(a), f = Math.cos(a), big = t % 20 === 0, mid = t % 10 === 0
    x.globalAlpha = f * (big ? .95 : .5); x.fillStyle = t === 0 ? '#b3d1e8' : '#f1f1f1'; x.fillRect(px - .6, base, t === 0 ? 2 : 1.2, big ? 20 : mid ? 14 : 9)
    if (big) { x.globalAlpha = f * f * .8 * clamp(Math.abs(px - cx) / 40, 0, 1); x.font = '500 14px Barlow, sans-serif'; x.textAlign = 'center'; x.fillText(knob === 'exposure' ? String(Math.abs(t) / 50) : String(Math.abs(t)), px, base + 38) }
  }
  x.globalAlpha = 1; x.fillStyle = '#b3d1e8'; x.beginPath(); x.moveTo(cx - 5, base - 9); x.lineTo(cx + 5, base - 9); x.lineTo(cx, base - 2); x.fill()
  x.fillStyle = '#f1f1f1'; x.font = '500 30px Barlow, sans-serif'; x.textAlign = 'center'; x.fillText(text(knob, v), cx, 32)
}
let held = null, spin = 0
const turn = (v) => { open.adj[knob] = clamp(v, one(knob) ? 0 : -100, 100); changed() }
const rest = () => { const v = open.adj[knob]; if (Math.abs(v) < 2.5) turn(0); else turn(Math.round(v)) }
ring.addEventListener('pointerdown', (e) => { ring.setPointerCapture(e.pointerId); cancelAnimationFrame(spin); spin = 0; keep(open); held = { x: e.clientX, v: open.adj[knob], t: e.timeStamp, speed: 0 } })
ring.addEventListener('pointermove', (e) => { if (!held) return; const k = 1 / (Math.min(ring.clientWidth / 2, 430) * .031), dv = -(e.clientX - held.x) * k, dt = Math.max(1, e.timeStamp - held.t); held.speed = held.speed * .6 + dv / dt * .4; held.x = e.clientX; held.t = e.timeStamp; held.v = clamp(held.v + dv, one(knob) ? 0 : -100, 100); turn(held.v) })
const free = (e) => { if (!held) return; let s = e.timeStamp - held.t > 80 ? 0 : held.speed, last = performance.now(); held = null; if (calm || Math.abs(s) < .02) return rest(); const go = (t) => { const dt = t - last; last = t; s *= .994 ** dt; turn(open.adj[knob] + s * dt); if (Math.abs(s) > .008) spin = requestAnimationFrame(go); else { spin = 0; rest() } }; spin = requestAnimationFrame(go) }
ring.addEventListener('pointerup', free); ring.addEventListener('pointercancel', free)
ring.addEventListener('dblclick', () => { cancelAnimationFrame(spin); spin = 0; turn(0) })
let rolled = 0
ring.addEventListener('wheel', (e) => { e.preventDefault(); if (e.timeStamp - rolled > 600) keep(open); rolled = e.timeStamp; turn(open.adj[knob] - Math.sign(e.deltaY || e.deltaX) * 2) }, { passive: false })
ring.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) keep(open); turn(open.adj[knob] + d) } else if (e.key === 'Home') { keep(open); turn(0) } })

// ---------- every control in one list ----------
$('#sheet').innerHTML = Object.entries(TABS).filter(([, t]) => t).map(([n, t]) => `<h2>${n}</h2>` + t.map(([k, l]) => `<label for="s-${k}">${l}<output id="o-${k}"></output><input id="s-${k}" type="range" min="${one(k) ? 0 : -100}" max="100"></label>`).join('')).join('')
KEYS.forEach(([k]) => { const s = $('#s-' + k); s.onpointerdown = () => keep(open); s.oninput = () => { open.adj[k] = Number(s.value); if (TABS[tab]?.some(([x]) => x === k)) knob = k; changed() }; s.ondblclick = () => { open.adj[k] = 0; changed() } })
const values = () => open && KEYS.forEach(([k]) => { $('#s-' + k).value = open.adj[k]; $('#o-' + k).textContent = text(k, open.adj[k]) })
$('#more').onclick = () => { const on = document.body.classList.toggle('sheet'); $('#more').setAttribute('aria-pressed', on); $('#more').textContent = on ? 'Close controls' : 'All controls'; if (!calm) { const end = performance.now() + 450, f = () => { follow(); if (performance.now() < end) requestAnimationFrame(f) }; f() } }

// ---------- compare, export, keys ----------
let hush = 0
const say = (t) => { const s = $('#say'); s.textContent = t; s.classList.add('on'); clearTimeout(hush); hush = setTimeout(() => s.classList.remove('on'), 1500) }
const look = (on) => { if (peek === on || !open) return; peek = on; $('#before').setAttribute('aria-pressed', on); paint(); if (on) { say('Original'); clearTimeout(hush) } else $('#say').classList.remove('on') }
const eye = $('#before'); eye.onpointerdown = (e) => { eye.setPointerCapture(e.pointerId); look(true) }; eye.onpointerup = eye.onpointercancel = eye.onblur = () => look(false)
eye.onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); look(true) } }; eye.onkeyup = () => look(false)
$('#save').onclick = async () => {
  const d = await window.claude?.use?.('downloads').catch(() => null)
  if (!d) return say('Saving works on claude.ai')
  darkroom.draw(open.src, open.src.width, open.src.height, open.look, open.adj, { px: Math.max(1, open.src.width / 1400) })
  const blob = await new Promise((r) => darkroom.canvas.toBlob(r, 'image/jpeg', .94))
  // The photo leaves as a print, like the last drawing.
  if (!calm) $('#view').animate([{ boxShadow: '0 0 0 0 #fff', transform: 'none' }, { boxShadow: '0 0 0 14px #fff', transform: 'scale(.93)', offset: .35 }, { boxShadow: '0 0 0 14px #fff', transform: 'scale(.93)', offset: .7 }, { boxShadow: '0 0 0 0 #fff', transform: 'none' }], { duration: 1100, easing: 'ease-in-out' })
  try { await d.save({ filename: `${open.name.replace(/\.\w+$/, '').replace(/[^\w-]+/g, '-')}_${LOOKS[open.look].replace(/\W+/g, '-').toLowerCase()}.jpg`, data: blob }); say('Saved') } catch (e) { if (e?.code !== 'declined') say('It could not be saved. Try again.') }
}
addEventListener('keydown', (e) => {
  if (!start.hidden || !open || e.target.matches?.('input')) return
  const k = e.key.toLowerCase(), i = photos.indexOf(open)
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); $('#undo').click() } else if (e.ctrlKey || e.metaKey) return
  else if (k === 'b' && !e.repeat) look(true); else if (k === 'j' || k === 'k') choose(clamp(open.look + (k === 'k' ? 1 : -1), 0, LOOKS.length - 1)); else if (k === 'arrowup' || k === 'arrowdown') { const p = photos[i + (k === 'arrowdown' ? 1 : -1)]; if (p) { e.preventDefault(); show(p) } }
})
addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'b') look(false) })

picture(LUT).then((i) => { for (const l of [lab, darkroom]) if (l.g) l.load(1, i); if (!lab.g) $('#msg').textContent = 'This browser has no WebGL, so photos cannot be shown here. Try Chrome, Edge or Safari.' })
document.fonts?.ready.then(() => { follow(); dial() })
play(0)
}
