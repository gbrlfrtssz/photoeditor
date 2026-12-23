// Start screen, the travelling pencil, photos, looks, the lens ring and the tabs.
const $ = (s, r = document) => r.querySelector(s), all = (s, r = document) => [...r.querySelectorAll(s)], clamp = (v, a, b) => Math.min(b, Math.max(a, v)), copy = (o) => JSON.parse(JSON.stringify(o))
const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild }, safe = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, narrow = () => innerWidth <= 820
const start = $('#start'), stage = $('#stage'), view = $('#view')
const TABS = { photo: ['Looks', 'References', 'Light', 'Colour', 'Curve', 'Masks', 'Finish'], motion: ['Camera', 'Movement', 'Wind', 'Frame'], video: ['Create', 'Shot', 'Text', 'Music', 'Look'] }
const S = { space: 'photo', tab: { photo: 'Looks', motion: 'Camera', video: 'Create' }, knob: {}, sheet: '', photos: [], open: null, wipe: 1, from: 0, peek: false, split: -1, mask: 0, show: -9, band: 0 }
const tab = () => S.tab[S.space]

// ---------- drawings: one landscape goes through every step ----------
const scene = (sky, sun, far, near, x = 0, w = 150) => `<g transform="translate(${x} 0)"><rect width="${w}" height="100" fill="${sky}"/><circle class="sun" cx="${w * .66}" cy="36" r="11" fill="${sun}"/><path d="M0 72C${w * .16} 50 ${w * .26} 44 ${w * .37} 46S${w * .6} 72 ${w * .74} 66 ${w * .9} 56 ${w} 58V100H0z" fill="${far}"/><path d="M0 88C${w * .3} 72 ${w * .55} 78 ${w * .7} 84S${w * .92} 88 ${w} 82V100H0z" fill="${near}"/></g>`
const BLUE = ['#b3d1e8', '#fff', '#6d92ab', '#33495a'], SAND = ['#e9c9a0', '#fff6e4', '#b07f55', '#5b3a2a'], GREY = ['#d9d9d9', '#fff', '#8b8b8b', '#3b3b3b'], LEAF = ['#9fc4b4', '#fdf3cf', '#4f8574', '#21443d'], ROSE = ['#e3b3ab', '#fff1ea', '#a06a72', '#4a3040']
const mini = (x, y, r, c, ...t) => `<g transform="translate(${x} ${y}) rotate(${r})"><g class="drop ${c}"><rect x="-30" y="-20" width="60" height="40" fill="#fff"/><svg x="-27" y="-17" width="54" height="34" viewBox="0 0 150 100" preserveAspectRatio="none">${scene(...t)}</svg></g></g>`
const pile = mini(52, 46, -11, '', '#8fb2cc', '#fff', '#54788f', '#2b3f4d') + mini(96, 48, 8, 'b', '#d8e6f0', '#fff', '#8ea9bb', '#4a606f') + mini(76, 62, -2, 'c', ...BLUE)
const ART = [['Open photos', pile],
  ['Choose a look', `<g class="belt">${[BLUE, SAND, GREY, LEAF, ROSE].map((c, i) => `<svg x="${4 + i * 49}" y="8" width="46" height="84" viewBox="0 0 80 100" preserveAspectRatio="xMidYMid slice">${scene(...c, 0, 80)}</svg>`).join('')}</g>`],
  ['Fine-tune', `<svg x="8" y="8" width="134" height="64" viewBox="0 0 150 72" preserveAspectRatio="xMidYMid slice"><rect width="150" height="100" fill="#46606f"/><rect class="dawn" width="150" height="100" fill="#b3d1e8"/><circle class="sun" cx="98" cy="30" r="11" fill="#fff"/><path d="M0 64C24 42 39 36 56 38S90 64 111 58s24-10 39-8v50H0z" fill="#54788f"/></svg><path d="M22 86h106" stroke="#7d7d7d" stroke-width="1.200"/><path d="M75 82v8" stroke="#7d7d7d" stroke-width="1.200"/><circle class="knob" cx="106" cy="86" r="4.500" fill="#fff"/>`],
  ['Export', `<svg x="0" y="26" width="150" height="74" viewBox="0 26 150 74"><g class="print"><rect x="38" y="16" width="74" height="70" fill="#fff"/><svg x="43" y="21" width="64" height="48" viewBox="0 0 150 100" preserveAspectRatio="xMidYMid slice">${scene(...SAND)}</svg></g></svg><rect x="24" y="18" width="102" height="9" rx="4.500" fill="#6d92ab"/><path d="M32 22.500h86" stroke="#131313" stroke-width="2" stroke-linecap="round"/>`]]
const ART2 = [['Your photos', pile],
  ['Cut to the beat', `<path d="M10 82h130" stroke="#7d7d7d"/>${[22, 46, 30, 58, 26, 50, 36, 62, 28, 44, 20].map((h, i) => `<rect class="beat" style="animation-delay:${i % 4 ? -.3 - i * .05 : 0}s" x="${14 + i * 11.5}" y="${82 - h}" width="7" height="${h}" rx="1" fill="${i % 4 ? '#6d92ab' : '#b3d1e8'}"/>`).join('')}`],
  ['A reel, ready to post', `<svg x="50" y="6" width="50" height="88" viewBox="0 0 50 88"><g class="slides">${[BLUE, SAND, ROSE, BLUE].map((c, i) => `<svg x="${i * 50}" width="50" height="88" viewBox="0 0 57 100" preserveAspectRatio="xMidYMid slice">${scene(...c, 0, 57)}</svg>`).join('')}</g></svg><rect x="50" y="6" width="50" height="88" rx="4" fill="none" stroke="#fff" stroke-width="2"/>`]]
const story = (el, art) => { el.innerHTML = art.map(([n, d], i) => `<li><svg class="art" viewBox="0 0 150 100" aria-hidden="true">${d}</svg><p>${i + 1}. ${n}</p></li>`).join(''); const li = [...el.children]; let at = -1, clock = 0; const play = (i) => { at = i; li.forEach((s, k) => s.classList.toggle('on', k === i)); mark($('svg', li[i])); clearTimeout(clock); if (!calm) clock = setTimeout(() => play((i + 1) % li.length), 3000) }; li.forEach((s, i) => s.addEventListener('pointerenter', () => at !== i && play(i))); return { play, stop: () => clearTimeout(clock), li, at: () => at } }

// ---------- the pencil: one mark that goes to the last thing chosen ----------
const pencil = $('#pencil'), stroke = $('path', pencil), pen = { target: null, x: 0, y: 0, w: 0, h: 0, id: 0 }
const spot = () => { const el = pen.target; if (!el?.isConnected) return null; const r = el.getBoundingClientRect(); if (!r.width) return null; const p = Math.max(3, r.width * .02); return { x: r.left - p, y: r.top - p, w: r.width + 2 * p, h: r.height + 2 * p, r } }
const place = (s) => { pencil.style.transform = `translate(${s.x}px,${s.y}px)`; pencil.style.width = s.w + 'px'; pencil.style.height = s.h + 'px'; Object.assign(pen, { x: s.x, y: s.y, w: s.w, h: s.h }) }
function mark(el) {
  if (!el) { pen.target = null; pencil.style.opacity = 0; return }
  if (pen.target === el) return
  const had = pen.target?.isConnected && pencil.style.opacity === '1', from = { ...pen }, id = ++pen.id, t0 = performance.now(); pen.target = el
  if (!spot()) return void (pencil.style.opacity = 0)
  pencil.style.opacity = 1; if (calm) return follow()
  const step = (t) => {
    if (id !== pen.id) return
    const to = spot(); if (!to) return
    const k = clamp((t - t0) / 460, 0, 1), e = 1 - (1 - k) ** 4, mix = (a) => !had ? to[a] : from[a] + (to[a] - from[a]) * e
    place({ x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h') })
    stroke.style.strokeDasharray = `${!had ? e : k < .35 ? 1 - k / .35 * .8 : .2 + .8 * ((k - .35) / .65)} 1` // lifts as it travels, and is drawn again where it lands
    if (k < 1) requestAnimationFrame(step); else { stroke.style.strokeDasharray = ''; follow() }
  }
  requestAnimationFrame(step)
}
function follow() {
  const s = spot(); if (!s) { pencil.style.opacity = 0; return }
  const box = pen.target.closest('.strip,#roll,#chips,.body,#line')?.getBoundingClientRect(), out = box && (s.r.left + s.w / 2 < box.left || s.r.right - s.w / 2 > box.right || s.r.top + s.h * .4 < box.top || s.r.bottom - s.h * .4 > box.bottom)
  const under = narrow() && S.sheet && !pen.target.closest('#sheet')
  pencil.style.opacity = out || under ? 0 : 1; place(s)
}
const chase = (ms = 460) => { if (calm) return follow(); const end = performance.now() + ms, f = () => { follow(); if (performance.now() < end) requestAnimationFrame(f) }; f() }
addEventListener('scroll', () => { pen.id++; stroke.style.strokeDasharray = ''; follow() }, true)
addEventListener('resize', () => { fit(); follow() })

// ---------- small tools ----------
let hush = 0
const say = (t) => { const s = $('#say'); s.textContent = t; s.classList.add('on'); clearTimeout(hush); hush = setTimeout(() => s.classList.remove('on'), 1900) }
const picture = (url) => new Promise((yes, no) => { const i = new Image(); i.onload = () => yes(i); i.onerror = no; i.src = url })
const shrink = (img, long) => { const s = Math.min(1, long / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); return c }
const lab = new Lab(view), dark = new Lab(document.createElement('canvas'))
/** Draws a photo with an edit into any small canvas. */
const small = (c, p, e, o) => { dark.draw(p, p.small, c.width, c.height, e, { still: true, ...o }); c.getContext('2d').drawImage(dark.canvas, 0, 0) }
const looked = (look) => ({ ...blankEdit(), look }), lookName = (i) => !i ? 'Original' : i < REF0 ? RECIPES[i - 1].n : REFS[i - REF0]?.name ?? 'Reference'
const lazy = new IntersectionObserver((l) => l.forEach((x) => { if (x.isIntersecting) { lazy.unobserve(x.target); x.target.draw() } }), { rootMargin: '200px' })

// ---------- photos ----------
let ids = 0
async function add(list) {
  const fresh = []; let bad = 0
  for (const [name, url, depth, cut] of list) try { const img = await picture(url), p = { id: `p${++ids}-`, name, src: shrink(img, 2400), small: shrink(img, 420), url, e: blankEdit(), past: [], motion: null }; p.st = study(p.small); if (depth) p.depth = await picture(depth); if (cut) p.cut = await picture(cut); fresh.push(p) } catch { bad++ }
  $('#msg').textContent = bad ? `${bad === 1 ? 'One file' : bad + ' files'} could not be opened. This demo opens JPG, PNG and WebP.` : ''
  if (!fresh.length) return
  S.photos.push(...fresh); rolls()
  if (!start.hidden) await enter(fresh[0]); else show(fresh[0])
}
const files = (f) => add([...f].map((x) => [x.name, URL.createObjectURL(x)]))
/** The first drawing becomes the photo: it grows out of its frame while the blue rolls up. */
async function enter(p) {
  opening.stop(); $('#edit').inert = false; S.open = null; show(p, true)
  const a = $('svg', opening.li[0]).getBoundingClientRect(), b = view.getBoundingClientRect()
  if (!calm) {
    const f = new Image(); f.id = 'fly'; f.src = p.url; await f.decode().catch(() => {}); document.body.append(f)
    const box = (r) => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }), o = { duration: 760, easing: 'cubic-bezier(.65,0,.15,1)', fill: 'both' }
    mark(null); start.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], o)
    await f.animate([box(a), box(b)], o).finished; f.remove(); start.getAnimations().forEach((x) => x.cancel())
  }
  start.hidden = true; mark($('#roll [aria-current=true]')); setTimeout(() => S.open === p && start.hidden && tab() === 'Looks' && mark($('#looks [aria-pressed=true] canvas')), calm ? 0 : 900); told()
}
const goHome = () => { if (!start.hidden) return; shut(); start.hidden = false; $('#edit').inert = true; mark(null); if (!calm) start.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 560, easing: 'cubic-bezier(.65,0,.15,1)' }); setTimeout(() => !start.hidden && opening.play(0), calm ? 0 : 420); told() }
const ratio = () => S.space === 'motion' ? motionRatio() : S.open.src.width / S.open.src.height
function fit() {
  if (!S.open) return
  const c = getComputedStyle(stage), w = stage.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), h = stage.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom), a = ratio(), W = Math.max(40, Math.min(w, h * a)), f = $('#fit')
  f.style.width = W + 'px'; f.style.height = W / a + 'px'; const r = $('#reel'), H = Math.min(h, w * 16 / 9); r.style.height = H + 'px'; r.style.width = H * 9 / 16 + 'px'; paint(); dial(); handles()
}
new ResizeObserver(() => { fit(); follow() }).observe(stage)
let queued = false
function paint() {
  if (queued || !S.open || S.space !== 'photo') return
  queued = true
  requestAnimationFrame(() => { queued = false; if (S.space !== 'photo') return; const d = Math.min(2, devicePixelRatio || 1), p = S.open; lab.draw(p, p.src, Math.round(view.clientWidth * d), Math.round(view.clientHeight * d), p.e, { from: S.from, wipe: S.wipe, raw: S.peek, split: S.split, px: d, show: S.show }); scopes() })
}
function show(p, quiet) {
  if (S.open === p) return
  const dir = S.photos.indexOf(p) > S.photos.indexOf(S.open) ? 1 : -1, was = S.open, f = $('#fit')
  const swap = () => { S.open = p; S.wipe = 1; S.from = p.e.look; S.mask = 0; S.show = -9; $('#name').textContent = p.name; $('#undo').disabled = !p.past.length; all('#roll .cell button').forEach((b, i) => b.setAttribute('aria-current', S.photos[i] === p)); fit(); panel(); if (S.sheet) sheet(S.sheet) }
  if (!was || quiet || calm || S.space === 'video') { swap(); if (!quiet) mark($('#roll [aria-current=true]')); return }
  f.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-28 * dir}px)` }], { duration: 130, easing: 'ease-in', fill: 'forwards' }).finished.then((a) => { swap(); a.cancel(); f.animate([{ opacity: 0, transform: `translateY(${34 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }); const c = $('#roll [aria-current=true]'); c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); mark(c) })
}
function rolls() {
  $('#roll').innerHTML = S.photos.map((p, i) => `<div class="cell"><button aria-label="Photo ${i + 1}" title="${safe(p.name)}"><canvas width="156" height="104"></canvas></button></div>`).join('') + '<button class="txt" id="all">Apply look to all</button><button class="txt" id="plus">Add photos</button>'
  all('#roll .cell button').forEach((b, i) => { b.onclick = () => show(S.photos[i]); little(i); b.setAttribute('aria-current', S.photos[i] === S.open) })
  $('#plus').onclick = () => $('#file').click()
  $('#all').onclick = () => {
    const others = S.photos.filter((p) => p !== S.open); if (!others.length) return
    others.forEach((p) => { keep(p); const m = p.e.masks; p.e = copy(S.open.e); p.e.masks = m })
    all('#roll .cell button').forEach((b, i) => { if (S.photos[i] !== S.open) setTimeout(() => { little(i); if (!calm) b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.09)' }, { transform: 'scale(1)' }], { duration: 340, easing: 'ease-out' }) }, calm ? 0 : 70 * i) })
    say(`Applied to ${others.length} ${others.length === 1 ? 'photo' : 'photos'}`)
  }
}
const little = (i) => { const c = all('#roll .cell canvas')[i]; if (c) small(c, S.photos[i], S.photos[i].e) }

// ---------- edits ----------
const keep = (p = S.open) => { p.past.push(copy(p.e)); if (p.past.length > 60) p.past.shift(); if (p === S.open) $('#undo').disabled = false }
let settle = 0
/** Call after any change to the open photo's edit. */
const changed = () => { paint(); dial(); values(); clearTimeout(settle); settle = setTimeout(() => { little(S.photos.indexOf(S.open)); names(); if (S.sheet === 'reference' || S.sheet === 'analysis') sheet(S.sheet) }, 140) }
function undo() { const s = S.open?.past.pop(); if (!s) return; S.from = S.open.e.look; const swept = S.from !== s.look; S.open.e = s; S.mask = Math.min(S.mask, Math.max(0, s.masks.length - 1)); $('#undo').disabled = !S.open.past.length; if (swept) develop(); panel(); changed(); say('Undone') }
let run = 0
/** The new look sweeps across the photo. */
function develop() { const id = ++run, t0 = performance.now(); if (calm) { S.wipe = 1; return paint() } const f = (t) => { if (id !== run) return; const k = clamp((t - t0) / 620, 0, 1); S.wipe = k < .5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2; paint(); if (k < 1) requestAnimationFrame(f) }; S.wipe = 0; requestAnimationFrame(f) }
function setLook(i) { if (i === S.open.e.look) return; keep(); S.from = S.open.e.look; S.open.e.look = i; develop(); changed() }
const FAVES = ['Kodachrome 64', 'Kodak Portra 400', 'Kodak Gold 200', 'Fujicolor Superia 100', 'Fujicolor Pro 400H', 'CineStill 800T', 'Velvia v2', 'Eterna v2', 'Kodak Ektar 100', 'Polaroid', 'Agfa Vista 100', 'Kodak Tri-X 400', 'Ilford HP5 Plus 400'].map((n) => RECIPES.findIndex((r) => r.n === n) + 1).filter(Boolean)
let strips = {}
const slide = (el) => { const b = el.closest('.strip'), r = el.getBoundingClientRect(), q = b.getBoundingClientRect(); if (r.left < q.left + 30 || r.right > q.right - 60) b.scrollBy({ left: r.left - q.left - q.width / 2 + r.width / 2, behavior: calm ? 'auto' : 'smooth' }) }
function looks() {
  const box = $('#looks'), now = S.open.e.look, list = [0, ...(now && now < REF0 && !FAVES.includes(now) ? [now] : []), ...FAVES], id = S.open.id + list.join()
  if (strips.looks !== id) { strips.looks = id; box.innerHTML = list.map((i) => `<button data-i="${i}"><canvas width="264" height="176"></canvas><span>${safe(lookName(i))}</span></button>`).join('') + `<button id="more62"><div class="box"><svg viewBox="0 0 24 24"><path d="M4 6h7v5H4zM13 6h7v5h-7zM4 13h7v5H4zM13 13h7v5h-7z"/></svg></div><span>All ${RECIPES.length} films</span></button>`; all('[data-i]', box).forEach((b) => { const i = +b.dataset.i; b.firstChild.draw = () => small(b.firstChild, S.open, looked(i)); lazy.observe(b.firstChild); b.onclick = () => { const again = i === S.open.e.look && i; setLook(i); looks(); const el = $(`#looks [data-i="${i}"]`); mark(el.firstChild); slide(el); if (again || S.sheet === 'recipe') sheet(i ? 'recipe' : '') } }); $('#more62').onclick = films }
  all('[data-i]', box).forEach((b) => b.setAttribute('aria-pressed', +b.dataset.i === now))
}

// ---------- tabs ----------
function panel() {
  const t = tab(); $('#tabs').innerHTML = TABS[S.space].map((n) => `<button aria-pressed="${n === t}">${n}</button>`).join('')
  all('#tabs button').forEach((b) => b.onclick = () => go(b.textContent)); const on = $('#tabs [aria-pressed=true]'); $('#tabs').scrollLeft = on.offsetLeft - $('#tabs').offsetLeft - 60
  const part = t === 'Colour' && S.knob.Colour === 'Wheels' ? 'Wheels' : t
  all('#panel>*').forEach((x) => x.hidden = !x.dataset.p.split(' ').includes(part)); if (part === 'Wheels') $('#ring').hidden = false
  $('#panel').classList.toggle('tall', t === 'Masks' || part === 'Wheels'); $('#ring').style.height = part === 'Wheels' ? '34px' : ''; $('#wheels').style.height = part === 'Wheels' ? '150px' : ''; $('#dial').hidden = part === 'Wheels' || (t === 'Masks' && !S.open.e.masks.length)
  if (t === 'Looks') looks(); if (t === 'References') refStrip(); if (t === 'Curve') curveUI(); if (t === 'Masks') chips(); if (part === 'Wheels') wheels(); if (S.space === 'motion') motionPanel(); if (S.space === 'video') timeline()
  S.show = -9; handles(); names(); dial(); values(); paint()
}
function go(t) { S.tab[S.space] = t; shown = null; panel(); if (S.space === 'video') sheet('video'); const el = { Looks: '#looks [aria-pressed=true]>:first-child', References: '#refs [aria-pressed=true] img', Masks: '#chips [aria-pressed=true] canvas', Camera: '#moves [aria-checked=true] svg', Frame: '#shapes [aria-checked=true] svg' }[t]; if (S.space !== 'video') mark((el && $(el)) || $('#roll [aria-current=true]')); told() }
function space(s) {
  if (S.space === s && !(s === 'video' && !REEL.shots.length)) return
  pause(); S.space = s; document.body.dataset.space = s; all('#spaces button').forEach((b) => b.setAttribute('aria-current', b.dataset.s === s)); compare(false); $('#scopes').hidden = true; $('#scope').setAttribute('aria-pressed', false)
  $('#reel').hidden = s !== 'video'; $('#cut').hidden = !(s === 'video' && !REEL.shots.length); $('#less').textContent = s === 'video' ? 'Play' : s === 'motion' ? 'Add to the reel' : 'AI analysis'; $('#more').textContent = 'All controls'; $('#more').style.visibility = s === 'motion' ? 'hidden' : ''
  if (s === 'video') { sheet(REEL.shots.length && !narrow() ? 'video' : ''); if (!REEL.shots.length) cutting.play(0); else pencilShot() } else { cutting.stop(); if (S.sheet === 'video') sheet('') ; if (s === 'motion') sheet('') }
  fit(); panel(); if (s !== 'video') setTimeout(() => S.space === s && go(tab()), 30); if (s === 'motion') moving(); told()
}

// ---------- the lens ring ----------
const ring = $('#dial'); let shown = null, held = null, spin = 0, rolled = 0
const text = (k, v) => { const s = v > 0 && !ONEWAY.includes(k) ? '+' : v < 0 ? '−' : ''; return k === 'exposure' ? s + (Math.abs(v) / 50).toFixed(1) : k === 'secs' ? v.toFixed(1) + ' s' : s + Math.abs(Math.round(v)) }
/** What the ring turns now: an object, its key, and the ends of the scale. */
function bound() {
  if (!S.open) return null
  const t = tab(), k = S.knob[t]
  if (t === 'Masks') { const m = S.open.e.masks[S.mask]; return m && { o: m.adj, k: k ?? 'exposure', min: -100, max: 100 } }
  if (S.space === 'motion') { const o = motionOf(S.open), n = t === 'Wind' ? 'wind' : k ?? 'distance'; return ['Movement', 'Wind'].includes(t) ? { o, k: n, min: n === 'secs' ? 1 : 0, max: n === 'secs' ? 3 : 100, unit: n === 'secs' ? .02 : 1 } : null }
  if (S.space !== 'photo' || !CONTROLS[t] || k === 'Wheels') return null
  const n = k ?? CONTROLS[t][0][0]; return { o: S.open.e.adj, k: n[0] === '#' ? `b${S.band}${n[1]}` : n, min: ONEWAY.includes(n) ? 0 : -100, max: 100 }
}
function names() {
  const t = tab(), el = $('#names'); if (!S.open) return
  let list = S.space === 'motion' ? (t === 'Movement' ? [['distance', 'Distance'], ['secs', 'Length'], ['sway', 'Walking sway'], ['depth', 'Depth']] : t === 'Wind' ? [['wind', 'Wind on the leaves']] : null) : t === 'Masks' ? (S.open.e.masks.length ? MASKKEYS : null) : CONTROLS[t]
  if (!list) { el.innerHTML = ''; return }
  const now = S.knob[t] ?? list[0][0], src = t === 'Masks' ? S.open.e.masks[S.mask].adj : S.space === 'motion' ? {} : S.open.e.adj, dot = (on) => on ? '<i></i>' : ''
  let h = list.map(([k, n]) => `<button data-k="${k}" aria-pressed="${k === now}">${n}${dot(src[k])}</button>`).join('')
  if (t === 'Colour') { const a = S.open.e.adj; h += `<hr>${BANDS.map(([n, c], i) => `<button class="dot" data-b="${i}" style="--c:${c}" aria-label="${n}" title="${n}" aria-pressed="${now[0] === '#' && i === S.band}"></button>`).join('')}${now[0] === '#' ? [['#h', 'Hue'], ['#s', 'Strength'], ['#l', 'Brightness']].map(([k, n]) => `<button data-k="${k}" aria-pressed="${k === now}">${n}${dot(a[`b${S.band}${k[1]}`])}</button>`).join('') : ''}<hr><button data-k="Wheels" aria-pressed="${now === 'Wheels'}">Wheels${dot([0, 1, 2].some((i) => a[`w${i}x`] || a[`w${i}y`]))}</button>` }
  if (el.last !== h) { el.last = h; const x = el.scrollLeft; el.innerHTML = h; el.scrollLeft = x }
  all('[data-k]', el).forEach((b) => b.onclick = () => { S.knob[t] = b.dataset.k; t === 'Colour' ? panel() : (names(), dial()) })
  all('[data-b]', el).forEach((b) => b.onclick = () => { S.band = +b.dataset.b; if (S.knob.Colour?.[0] !== '#') S.knob.Colour = '#s'; panel() })
}
function dial() {
  const B = bound(); if (!B || !ring.clientWidth) return
  const v = B.o[B.k], w = ring.clientWidth, h = ring.clientHeight, d = Math.min(2, devicePixelRatio || 1), x = ring.getContext('2d'), u = B.unit ?? 1, val = v / u
  ring.setAttribute('aria-label', B.k); ring.setAttribute('aria-valuemin', B.min); ring.setAttribute('aria-valuemax', B.max); ring.setAttribute('aria-valuenow', v); ring.setAttribute('aria-valuetext', text(B.k, v))
  if (ring.width !== Math.round(w * d) || ring.height !== Math.round(h * d)) { ring.width = Math.round(w * d); ring.height = Math.round(h * d) }
  if (shown === null || calm || held || spin) shown = val; else { shown += (val - shown) * .24; if (Math.abs(val - shown) > .15) requestAnimationFrame(dial); else shown = val }
  x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h)
  const R = Math.min(w / 2, 430), cx = w / 2, step = .031, base = 50, zero = S.space === 'motion' ? null : 0
  for (let t = Math.ceil(B.min / u); t <= B.max / u; t += 2) { // marks sit on a cylinder, so they close up and fade towards its sides
    const a = (t - shown) * step; if (Math.abs(a) > 1.5) continue
    const px = cx + R * Math.sin(a), f = Math.cos(a), big = t % 20 === 0 || (u !== 1 && t % 25 === 0), mid = t % 10 === 0
    x.globalAlpha = f * (big ? .95 : .5); x.fillStyle = t === zero ? '#b3d1e8' : '#f1f1f1'; x.fillRect(px - .6, base, t === zero ? 2 : 1.2, big ? 20 : mid ? 14 : 9)
    if (big) { x.globalAlpha = f * f * .8 * clamp(Math.abs(px - cx) / 40, 0, 1); x.font = '500 14px Barlow, sans-serif'; x.textAlign = 'center'; x.fillText(u !== 1 ? String(+(t * u).toFixed(1)) : B.k === 'exposure' ? String(Math.abs(t) / 50) : String(Math.abs(t)), px, base + 38) }
  }
  x.globalAlpha = 1; x.fillStyle = '#b3d1e8'; x.beginPath(); x.moveTo(cx - 5, base - 9); x.lineTo(cx + 5, base - 9); x.lineTo(cx, base - 2); x.fill()
  x.fillStyle = '#f1f1f1'; x.font = '500 30px Barlow, sans-serif'; x.textAlign = 'center'; x.fillText(text(B.k, v), cx, 32)
}
const grab = () => { if (S.space === 'photo') keep(); if (tab() === 'Masks') { S.show = -9; paint() } }
const turn = (v) => { const B = bound(); if (!B) return; B.o[B.k] = clamp(v, B.min, B.max); S.space === 'photo' ? changed() : dial() }
const rest = () => { const B = bound(), v = B.o[B.k]; if (B.k === 'secs') turn(Math.round(v * 10) / 10); else if (Math.abs(v) < 2.5) turn(0); else turn(Math.round(v)) }
ring.addEventListener('pointerdown', (e) => { const B = bound(); if (!B) return; ring.setPointerCapture(e.pointerId); cancelAnimationFrame(spin); spin = 0; grab(); held = { x: e.clientX, v: B.o[B.k], t: e.timeStamp, speed: 0 } })
ring.addEventListener('pointermove', (e) => { if (!held) return; const B = bound(), k = (B.unit ?? 1) / (Math.min(ring.clientWidth / 2, 430) * .031), dv = -(e.clientX - held.x) * k, dt = Math.max(1, e.timeStamp - held.t); held.speed = held.speed * .6 + dv / dt * .4; held.x = e.clientX; held.t = e.timeStamp; held.v = clamp(held.v + dv, B.min, B.max); turn(held.v) })
const free = (e) => { if (!held) return; const B = bound(), u = B.unit ?? 1; let s = e.timeStamp - held.t > 80 ? 0 : held.speed, last = performance.now(); held = null; if (calm || Math.abs(s) < .02 * u) return rest(); const f = (t) => { const dt = t - last; last = t; s *= .994 ** dt; turn(B.o[B.k] + s * dt); if (Math.abs(s) > .008 * u) spin = requestAnimationFrame(f); else { spin = 0; rest() } }; spin = requestAnimationFrame(f) }
ring.addEventListener('pointerup', free); ring.addEventListener('pointercancel', free)
ring.addEventListener('dblclick', () => { cancelAnimationFrame(spin); spin = 0; turn(S.space === 'motion' ? MOTION0[bound().k] : 0) })
ring.addEventListener('wheel', (e) => { const B = bound(); if (!B) return; e.preventDefault(); if (e.timeStamp - rolled > 600) grab(); rolled = e.timeStamp; turn(B.o[B.k] - Math.sign(e.deltaY || e.deltaX) * 2 * (B.unit ?? 1)) }, { passive: false })
ring.addEventListener('keydown', (e) => { const B = bound(), d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d && B) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) grab(); turn(B.o[B.k] + d * (B.unit ?? 1) * (B.unit ? 5 : 1)) } })
