// Start-up, keys, and the review bar that jumps to every screen.
const opening = story($('#steps'), ART)
$('#pick').onclick = () => $('#file').click()
$('#try').onclick = async () => { if (!S.photos.length) await samples(); else enter(S.photos[0]) }
$('#file').onchange = (e) => { files(e.target.files); e.target.value = '' }
const samples = () => add(window.DATA.photos)
addEventListener('dragover', (e) => { e.preventDefault(); start.classList.add('over'); if (!start.hidden && opening.at() !== 0) opening.play(0) })
addEventListener('dragleave', (e) => { if (!e.relatedTarget) start.classList.remove('over') })
const isRef = () => start.hidden && S.space === 'photo' && (!$('#search').hidden || tab() === 'References'), bring = (f) => { if (isRef()) { shut(); addRefs([...f].map((x) => [x.name.replace(/\.\w+$/, ''), URL.createObjectURL(x)])) } else files(f) }
addEventListener('drop', (e) => { e.preventDefault(); start.classList.remove('over'); if (e.dataTransfer.files.length) bring(e.dataTransfer.files) })
addEventListener('paste', (e) => { const f = e.clipboardData?.files; if (f?.length) { e.preventDefault(); bring(f) } })
$('#home').onclick = goHome; $('#undo').onclick = undo; all('#spaces button').forEach((b) => b.onclick = () => space(b.dataset.s))
const peek = (on) => { if (S.peek === on || !S.open) return; S.peek = on; $('#eye').setAttribute('aria-pressed', on); paint(); if (on) { say('Original'); clearTimeout(hush) } else $('#say').classList.remove('on') }
const eye = $('#eye'); eye.onpointerdown = (e) => { eye.setPointerCapture(e.pointerId); peek(true) }; eye.onpointerup = eye.onpointercancel = eye.onblur = () => peek(false); eye.onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); peek(true) } }; eye.onkeyup = () => peek(false)
all('[data-bg]').forEach((b) => b.onclick = () => { document.body.classList.toggle('black', b.dataset.bg === 'black'); all('[data-bg]').forEach((x) => x.setAttribute('aria-pressed', x === b)) })
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { $('#index').hidden = true; if (all('.layer').some((l) => !l.hidden) || !$('#pop').hidden) { shut(); told() } else if (S.sheet && S.space !== 'video') sheet(''); return }
  if (!start.hidden || !S.open || e.target.matches?.('input,textarea,select') || help.open || all('.layer').some((l) => !l.hidden)) return
  const k = e.key.toLowerCase(), i = S.photos.indexOf(S.open), mod = e.ctrlKey || e.metaKey
  if (S.space === 'video') { if (k === ' ' && !e.target.matches('button')) { e.preventDefault(); playing() ? pause() : play() } return }
  if (mod && k === 'z') { e.preventDefault(); undo() } else if (mod) return
  else if (k === 'b' && !e.repeat && S.space === 'photo') peek(true)
  else if ((k === 'j' || k === 'k') && S.space === 'photo') { const l = [0, ...FAVES], n = l[clamp(l.indexOf(S.open.e.look) + (k === 'k' ? 1 : -1), 0, l.length - 1)]; setLook(n); if (tab() === 'Looks') { looks(); const el = $(`#looks [data-i="${n}"]`); mark(el.firstChild); slide(el) } }
  else if (k === 'arrowup' || k === 'arrowdown') { const p = S.photos[i + (k === 'arrowdown' ? 1 : -1)]; if (p) { e.preventDefault(); show(p) } }
})
addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'b') peek(false) })

// ---------- every screen, for the review ----------
const ready = async () => { if (!S.photos.length) { await Promise.all([]); const l = window.DATA.photos; const calmly = start.hidden; await samples(); if (!calmly) await new Promise((r) => setTimeout(r, 60)) } else if (!start.hidden) await enter(S.open ?? S.photos[0]); shut() }
const photo = (t, more) => async () => { await ready(); if (S.space !== 'photo') space('photo'); sheet(''); compare(false); $('#scopes').hidden = true; $('#scope').setAttribute('aria-pressed', false); if (t === 'Colour') S.knob.Colour = 'warmth'; go(t); await more?.() }
const film = (t) => async () => { await ready(); if (!REEL.shots.length) { space('video'); cutReel(true) } else space('video'); go(t); if (t === 'Shot') pencilShot(); if (t === 'Text') { word = 0; clock = 1.2 * beat(); pause(); timeline(); sheet('video') } }
const SCREENS = [['Photo', 'Start', async () => goHome()], ['Photo', 'Looks', photo('Looks')], ['Photo', 'All films', photo('Looks', films)], ['Photo', 'Film details', photo('Looks', () => { if (!S.open.e.look || S.open.e.look >= REF0) { setLook(FAVES[1]); looks() } const el = $('#looks [aria-pressed=true] canvas'); mark(el); slide(el); sheet('recipe') })], ['Photo', 'References', photo('References', () => { if (S.open.e.look < REF0) { setLook(REF0); refStrip(); mark($('#refs [aria-pressed=true] img')) } })], ['Photo', 'Reference details', photo('References', () => { if (S.open.e.look < REF0) { setLook(REF0); refStrip() } sheet('reference') })], ['Photo', 'Find references', photo('References', () => finder(''))], ['Photo', 'AI analysis', photo('Looks', () => sheet('analysis'))],
  ['Adjust', 'Light', photo('Light')], ['Adjust', 'Colour', photo('Colour')], ['Adjust', 'Colour mixer', photo('Colour', () => { S.knob.Colour = '#s'; panel() })], ['Adjust', 'Colour wheels', photo('Colour', () => { S.knob.Colour = 'Wheels'; panel() })], ['Adjust', 'Curve', photo('Curve')], ['Adjust', 'Masks', photo('Masks', () => { if (!S.open.e.masks.length) newMask(S.open.cut ? 'object' : 'linear') })], ['Adjust', 'Finish', photo('Finish')], ['Adjust', 'All controls', photo('Light', () => sheet('controls'))], ['Adjust', 'Before and after', photo('Looks', () => { if (!S.open.e.look) { setLook(FAVES[0]); looks() } compare(true) })], ['Adjust', 'Scopes', photo('Light', () => $('#scope').onclick())], ['Adjust', 'Export', photo('Looks', exporter)],
  ['Motion and video', 'Motion: camera', async () => { await ready(); space('motion'); go('Camera') }], ['Motion and video', 'Motion: movement', async () => { await ready(); space('motion'); go('Movement') }], ['Motion and video', 'Motion: wind', async () => { await ready(); space('motion'); go('Wind') }], ['Motion and video', 'Motion: frame', async () => { await ready(); space('motion'); go('Frame') }], ['Motion and video', 'Video: empty', async () => { await ready(); pause(); REEL.shots = []; space('video') }], ['Motion and video', 'Video: create', film('Create')], ['Motion and video', 'Video: shot', film('Shot')], ['Motion and video', 'Video: text', film('Text')], ['Motion and video', 'Video: music', film('Music')], ['Motion and video', 'Video: look', film('Look')]]
let here = 0, jumping = false
/** Works out which screen is showing, so the bar follows along when the design itself is used. */
function told() {
  if (jumping) return
  const t = tab(), k = S.knob.Colour, n = !start.hidden ? 'Start' : !$('#films').hidden ? 'All films' : !$('#search').hidden ? 'Find references' : !$('#pop').hidden ? 'Export' : S.space === 'motion' ? 'Motion: ' + t.toLowerCase() : S.space === 'video' ? (REEL.shots.length ? 'Video: ' + t.toLowerCase() : 'Video: empty') : S.sheet === 'recipe' ? 'Film details' : S.sheet === 'reference' ? 'Reference details' : S.sheet === 'analysis' ? 'AI analysis' : S.sheet === 'controls' ? 'All controls' : t === 'Colour' ? (k === 'Wheels' ? 'Colour wheels' : k?.[0] === '#' ? 'Colour mixer' : 'Colour') : t
  const i = SCREENS.findIndex(([, x]) => x === n); if (i >= 0) here = i; $('#where').textContent = SCREENS[here][1]
}
const jump = async (i) => { if (jumping) return; here = (i + SCREENS.length) % SCREENS.length; jumping = true; $('#index').hidden = true; $('#where').setAttribute('aria-expanded', false); $('#where').textContent = SCREENS[here][1]; try { await SCREENS[here][2]() } finally { jumping = false } }
$('#prev').onclick = () => jump(here - 1); $('#next').onclick = () => jump(here + 1)
$('#where').onclick = () => { const x = $('#index'); x.hidden = !x.hidden; $('#where').setAttribute('aria-expanded', !x.hidden); if (x.hidden) return; x.innerHTML = [...new Set(SCREENS.map(([g]) => g))].map((g) => `<div><h3>${g}</h3>${SCREENS.map(([h, n], i) => h === g ? `<button data-i="${i}" aria-current="${i === here}">${n}</button>` : '').join('')}</div>`).join(''); all('[data-i]', x).forEach((b) => b.onclick = () => jump(+b.dataset.i)) }
addEventListener('pointerdown', (e) => { if (!e.target.closest('#index,#where')) $('#index').hidden = true })

picture(window.DATA.lut).then(async (i) => { for (const l of [lab, dark]) if (l.G) l.films(i); if (!lab.G) $('#msg').textContent = 'This browser has no WebGL, so photos cannot be shown here. Try Chrome, Edge or Safari.'; await addRefs(window.DATA.refs.slice(0, 4).map(([n, u]) => [n, u, true]), false) })
document.fonts?.ready.then(() => { follow(); dial() })
opening.play(0)
