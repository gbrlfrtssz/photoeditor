// Picture engine: the editor's own film recipes as colour tables, live controls, curves, colour wheels and four mask layers.
const RECIPES = window.DATA.recipes, REF0 = RECIPES.length + 1, REFMAX = 12, ROWS = RECIPES.length + REFMAX
const BANDS = [['Red', '#d9534f', 0], ['Orange', '#e08a3c', 30], ['Yellow', '#d9c33f', 55], ['Green', '#5cab58', 115], ['Aqua', '#4bb9b4', 178], ['Blue', '#4c78d8', 222], ['Purple', '#8a5fd0', 268], ['Magenta', '#cf57a8', 318]]
const CONTROLS = { Light: [['exposure', 'Exposure'], ['contrast', 'Contrast'], ['highlights', 'Highlights'], ['shadows', 'Shadows'], ['whites', 'Whites'], ['blacks', 'Blacks']], Colour: [['warmth', 'Warmth'], ['tint', 'Tint'], ['saturation', 'Saturation'], ['vibrance', 'Vibrance']], Finish: [['grain', 'Grain'], ['vignette', 'Vignette'], ['fade', 'Fade']] }
const KEYS = Object.values(CONTROLS).flat().map(([k]) => k), ONEWAY = ['grain', 'fade', 'wind', 'distance', 'sway', 'depth']
const MASKKEYS = [['exposure', 'Exposure'], ['contrast', 'Contrast'], ['warmth', 'Warmth'], ['saturation', 'Saturation']]
const line = () => [[0, 0], [1, 1]]
const blankAdj = () => Object.fromEntries([...KEYS, ...BANDS.flatMap((_, i) => ['h', 's', 'l'].map((c) => `b${i}${c}`)), ...[0, 1, 2].flatMap((i) => [`w${i}x`, `w${i}y`])].map((k) => [k, 0]))
const blankEdit = () => ({ look: 0, adj: blankAdj(), curve: { rgb: line(), red: line(), green: line(), blue: line() }, masks: [] })

const VERT = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}'
const FRAG = `precision highp float;varying vec2 v;uniform sampler2D img,lut,curve,mask;uniform float A,B,wipe,rows,raw,split,show,layers;uniform vec2 cover,px;uniform float ${KEYS.join(',')};uniform vec3 band[8],wheel[3];uniform vec4 la[4];
vec3 film(vec3 c,float r){if(r<.5)return c;c=clamp(c,0.,1.)*31.;float b=floor(c.b),f=c.b-b;float y=((r-1.)*32.+c.g+.5)/(rows*32.);vec3 a=texture2D(lut,vec2((b*32.+c.r+.5)/1024.,y)).rgb,d=texture2D(lut,vec2((min(b+1.,31.)*32.+c.r+.5)/1024.,y)).rgb;return mix(a,d,f);}
float rnd(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec3 light(vec3 c,float e,float w,float t){c=pow(max(c,0.),vec3(2.2))*exp2(e*2.);c*=vec3(1.+w*.22,1.-t*.12,1.-w*.24);return pow(max(c,0.),vec3(1./2.2));}
vec3 punch(vec3 c,float k){c=clamp(c,0.,1.);vec3 s=c*c*(3.-2.*c);return k>0.?mix(c,s,k*.9):mix(c,vec3(.5)+(c-.5)*.45,-k*.8);}
vec3 hsv(vec3 c){vec4 K=vec4(0.,-1./3.,2./3.,-1.),p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)),q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));float d=q.x-min(q.w,q.y);return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-5)),d/(q.x+1e-5),q.x);}
vec3 rgb(vec3 c){vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.);return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y);}
void main(){vec2 u=(vec2(v.x,1.-v.y)-.5)*cover+.5;vec3 c=texture2D(img,u).rgb;if(raw>.5||v.x<split){gl_FragColor=vec4(c,1.);return;}
c=light(c,exposure,warmth,tint);float l=lum(c);c+=shadows*.32*c*pow(1.-clamp(l,0.,1.),2.)*2.;c+=highlights*.3*smoothstep(.35,1.,l)*(highlights>0.?(1.-c*.5):c);c+=whites*.16*smoothstep(.5,1.,l);c+=blacks*.12*(1.-smoothstep(0.,.5,l));c=punch(c,contrast);
l=lum(c);float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b));c=mix(vec3(l),c,1.+saturation+vibrance*(1.-(mx-mn))*.8);c=clamp(c,0.,1.);
c=vec3(texture2D(curve,vec2(c.r*.996+.002,.5)).r,texture2D(curve,vec2(c.g*.996+.002,.5)).g,texture2D(curve,vec2(c.b*.996+.002,.5)).b);
vec3 h=hsv(c);float H=h.x*360.;vec3 m=vec3(0.);${BANDS.map(([, , d], i) => `m+=band[${i}]*max(0.,1.-min(abs(H-${d}.),360.-abs(H-${d}.))/38.);`).join('')}m*=smoothstep(.04,.25,h.y);h.x=fract(h.x+m.x*.09);h.y=clamp(h.y*(1.+m.y),0.,1.);h.z=clamp(h.z*(1.+m.z*.5),0.,1.);c=rgb(h);
l=lum(c);c+=wheel[0]*(1.-smoothstep(0.,.55,l))+wheel[1]*(1.-abs(l-.5)*2.)+wheel[2]*smoothstep(.45,1.,l);
float k=smoothstep(wipe*1.16-.16,wipe*1.16,v.x);c=mix(film(c,B),film(c,A),k);c=mix(c,c*.82+.12,fade);
vec4 M=texture2D(mask,u);vec3 base=c;float a;${[0, 1, 2, 3].map((i) => `if(layers>${i}.5){vec3 e=punch(light(base,la[${i}].x,la[${i}].z,0.),la[${i}].y);e=mix(vec3(lum(e)),e,1.+la[${i}].w);a=M[${i}];c=mix(c,e,a);if(abs(show-${i}.)<.5)c=mix(c,vec3(1.,.3,.26),a*.55);}`).join('')}
vec2 q=v-.5;c*=1.+vignette*dot(q,q)*1.7;vec2 g=floor(gl_FragCoord.xy/px);c+=(rnd(g)+rnd(g+7.)-1.)*grain*.2*(1.-abs(l-.45));gl_FragColor=vec4(c,1.);}`

const makeGL = (canvas, frag, names) => {
  const g = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false }); if (!g) return null
  const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) console.error(g.getShaderInfoLog(o)); return o }, p = g.createProgram()
  g.attachShader(p, sh(g.VERTEX_SHADER, VERT)); g.attachShader(p, sh(g.FRAGMENT_SHADER, frag)); g.linkProgram(p); g.useProgram(p)
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); const a = g.getAttribLocation(p, 'p'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0)
  g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE)
  names.forEach((n, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, g.createTexture()); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); g.uniform1i(g.getUniformLocation(p, n), i) })
  const at = {}, loc = (n) => (at[n] ??= g.getUniformLocation(p, n))
  return { g, f: (n, v) => g.uniform1f(loc(n), v), f2: (n, a, b) => g.uniform2f(loc(n), a, b), v3: (n, v) => g.uniform3fv(loc(n), v), v4: (n, v) => g.uniform4fv(loc(n), v), pic: (i, s) => { g.activeTexture(g.TEXTURE0 + i); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, s) }, go: (w, h) => { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h } g.viewport(0, 0, w, h) }, draw: () => g.drawArrays(g.TRIANGLES, 0, 3) }
}

/** A smooth curve through the points that never overshoots. */
function curveTable(p) {
  const n = p.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d[i] = (p[i + 1][1] - p[i][1]) / Math.max(1e-4, p[i + 1][0] - p[i][0])
  for (let i = 0; i < n; i++) m[i] = !i ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])
  return Float32Array.from({ length: 256 }, (_, k) => { const x = k / 255; if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (x > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, a = t * t, b = a * t; return Math.min(1, Math.max(0, (2 * b - 3 * a + 1) * p[i][1] + (b - 2 * a + t) * h * m[i] + (3 * a - 2 * b) * p[i + 1][1] + (b - a) * h * m[i + 1])) })
}

/** What a mask covers, on a small grid of the photo. */
const covers = new Map()
function coverage(p, m) {
  const id = p.id + JSON.stringify({ ...m, adj: 0, name: 0 }), old = covers.get(id); if (old) return old
  const w = 360, h = Math.round(360 * p.small.height / p.small.width), out = new Uint8Array(w * h), c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d', { willReadFrequently: true }), s = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a || 1e-4))); return t * t * (3 - 2 * t) }
  if (m.type === 'object' && p.cut) x.drawImage(p.cut, 0, 0, w, h)
  if (m.type === 'brightness' || m.type === 'colour') x.drawImage(p.small, 0, 0, w, h)
  if (m.type === 'lasso' && m.pts.length > 2) { x.fillStyle = '#fff'; x.beginPath(); m.pts.forEach(([a, b]) => x.lineTo(a * w, b * h)); x.fill() }
  if (m.type === 'brush') { x.strokeStyle = '#fff'; x.lineCap = x.lineJoin = 'round'; x.lineWidth = w * .09; for (const l of m.strokes) { x.beginPath(); l.forEach(([a, b]) => x.lineTo(a * w, b * h)); if (l.length === 1) x.lineTo(l[0][0] * w + .1, l[0][1] * h); x.stroke() } }
  const d = x.getImageData(0, 0, w, h).data, R = h / w
  for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) {
    const u = k / w, v = j / h, r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; let a = r / 255
    if (m.type === 'linear') { const dx = m.b[0] - m.a[0], dy = (m.b[1] - m.a[1]) * R; a = 1 - s(0, 1, ((u - m.a[0]) * dx + (v - m.a[1]) * R * dy) / (dx * dx + dy * dy || 1e-4)) }
    else if (m.type === 'oval') a = 1 - s(.55, 1.05, Math.hypot((u - m.a[0]) / m.b[0], (v - m.a[1]) / m.b[1]))
    else if (m.type === 'brightness') a = s(m.from - .12, m.from + .12, (r * .299 + g * .587 + b * .114) / 255)
    else if (m.type === 'colour') { const t = (q, e, f) => { const z = q + e + f + 1; return [q / z, e / z] }, A = t(r, g, b), B = t(...m.rgb); a = (1 - s(.03, .12, Math.hypot(A[0] - B[0], A[1] - B[1]))) * s(10, 40, Math.max(r, g, b)) }
    out[i] = 255 * (m.invert ? 1 - a : a)
  }
  if (m.type === 'brush' || m.type === 'lasso') { const q = m.type === 'brush' ? 7 : 2; for (let n = 0; n < 2; n++) { const t = out.slice(); for (let j = 0; j < h; j++) { let z = 0; for (let k = -q; k < w; k++) { if (k + q < w) z += t[j * w + k + q]; if (k - q - 1 >= 0) z -= t[j * w + k - q - 1]; if (k >= 0) out[j * w + k] = z / (2 * q + 1) } } const y = out.slice(); for (let k = 0; k < w; k++) { let z = 0; for (let j = -q; j < h; j++) { if (j + q < h) z += y[(j + q) * w + k]; if (j - q - 1 >= 0) z -= y[(j - q - 1) * w + k]; if (j >= 0) out[j * w + k] = z / (2 * q + 1) } } } }
  if (covers.size > 40) covers.delete(covers.keys().next().value)
  const got = { w, h, out }; covers.set(id, got); return got
}

/** Measured tone and colour of a picture: brightness is l, then blue-yellow and red-green. */
function study(src) {
  const c = document.createElement('canvas'), s = 160 / Math.max(src.width, src.height); c.width = Math.round(src.width * s); c.height = Math.round(src.height * s); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, c.width, c.height)
  const d = x.getImageData(0, 0, c.width, c.height).data, n = d.length / 4, L = new Float32Array(n), m = [0, 0, 0], q = [0, 0, 0], bin = new Map()
  let sat = 0
  for (let i = 0; i < n; i++) { const r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255, l = r * .299 + g * .587 + b * .114, v = [l, b - l, r - l]; L[i] = l; sat += Math.max(r, g, b) - Math.min(r, g, b); v.forEach((z, k) => { m[k] += z; q[k] += z * z }); const id = (r * 5 | 0) * 36 + (g * 5 | 0) * 6 + (b * 5 | 0), e = bin.get(id) ?? [0, 0, 0, 0]; e[0]++; e[1] += r; e[2] += g; e[3] += b; bin.set(id, e) }
  L.sort(); const mean = m.map((v) => v / n), sd = q.map((v, k) => Math.sqrt(Math.max(1e-6, v / n - mean[k] ** 2)))
  const top = [...bin.values()].sort((a, b) => b[0] - a[0]).map((e) => [e[1] / e[0], e[2] / e[0], e[3] / e[0]]), pal = []
  for (const t of top) if (pal.length < 5 && pal.every((o) => Math.hypot(o[0] - t[0], o[1] - t[1], o[2] - t[2]) > .16)) pal.push(t)
  const hex = pal.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]).map((t) => '#' + t.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join(''))
  return { mean, sd, p: [.05, .5, .95].map((k) => L[Math.floor(k * (n - 1))]), sat: sat / n, warm: mean[2] - mean[1], pal: hex }
}
/** A colour table that gives one picture the tone and colour of another. The real editor solves its sliders instead. */
function matchTable(a, b) {
  const N = 32, o = new Uint8Array(1024 * 32 * 3), k = .62, lim = (v) => Math.min(1.7, Math.max(.45, v)), r1 = lim(b.sd[1] / a.sd[1]), r2 = lim(b.sd[2] / a.sd[2]), T = curveTable([[0, Math.max(0, b.p[0] - a.p[0]) * .25], [Math.max(.03, a.p[0]), a.p[0] + (b.p[0] - a.p[0]) * .45], [Math.max(a.p[0] + .08, a.p[1]), a.p[1] + (b.p[1] - a.p[1]) * .7], [Math.min(.97, Math.max(a.p[1] + .1, a.p[2])), a.p[2] + (b.p[2] - a.p[2]) * .7], [1, 1 - Math.max(0, a.p[2] - b.p[2]) * .5]].map(([x, y], i) => [x + i * .001, Math.min(1, Math.max(0, y))]))
  for (let g = 0; g < N; g++) for (let bl = 0; bl < N; bl++) for (let r = 0; r < N; r++) { const R = r / 31, G = g / 31, B = bl / 31, l = R * .299 + G * .587 + B * .114, u = ((B - l) - a.mean[1]) * r1 + b.mean[1], v = ((R - l) - a.mean[2]) * r2 + b.mean[2], edge = Math.min(1, 4.4 * l * (1 - l) + .04), cu = (B - l) + (u - (B - l)) * k * edge, cv = (R - l) + (v - (R - l)) * k * edge, y = T[Math.round(l * 255)], i = (g * 1024 + bl * 32 + r) * 3, rr = y + cv, bb = y + cu; o[i] = 255 * Math.min(1, Math.max(0, rr)); o[i + 1] = 255 * Math.min(1, Math.max(0, (y - .299 * rr - .114 * bb) / .587)); o[i + 2] = 255 * Math.min(1, Math.max(0, bb)) }
  return o
}
const REFS = [] // {name, img, st}

class Lab {
  constructor(canvas) {
    this.canvas = canvas; const G = this.G = makeGL(canvas, FRAG, ['img', 'lut', 'curve', 'mask']); if (!G) return
    const g = G.g; g.activeTexture(g.TEXTURE1); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, 1024, ROWS * 32, 0, g.RGB, g.UNSIGNED_BYTE, null); G.f('rows', ROWS); this.slot = {}; this.maskKey = this.curveKey = null
    g.activeTexture(g.TEXTURE3); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4))
  }
  films(img) { const g = this.G.g; g.activeTexture(g.TEXTURE1); g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, g.RGB, g.UNSIGNED_BYTE, img) }
  match(p, look) { const i = look - REF0; if (i < 0 || !REFS[i] || this.slot[i] === p.id + REFS[i].id) return; this.slot[i] = p.id + REFS[i].id; const g = this.G.g; g.activeTexture(g.TEXTURE1); g.texSubImage2D(g.TEXTURE_2D, 0, 0, (look - 1) * 32, 1024, 32, g.RGB, g.UNSIGNED_BYTE, matchTable(p.st, REFS[i].st)) }
  /** Draws a photo with an edit. `src` is the picture to use: the large one or the small one. */
  draw(p, src, w, h, e, o = {}) {
    const G = this.G; if (!G) return; const g = G.g
    if (this.src !== src) { G.pic(0, src); this.src = src }
    G.go(w, h); this.match(p, e.look); if (o.from) this.match(p, o.from)
    const ck = JSON.stringify(e.curve); if (ck !== this.curveKey) { this.curveKey = ck; const [m, r, gr, b] = ['rgb', 'red', 'green', 'blue'].map((k) => curveTable(e.curve[k])), t = new Uint8Array(768); for (let i = 0; i < 256; i++) { const v = Math.round(m[i] * 255); t[i * 3] = r[v] * 255; t[i * 3 + 1] = gr[v] * 255; t[i * 3 + 2] = b[v] * 255 } g.activeTexture(g.TEXTURE2); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, 256, 1, 0, g.RGB, g.UNSIGNED_BYTE, t) }
    const ms = e.masks.slice(0, 4); G.f('layers', ms.length)
    if (ms.length) { const cs = ms.map((m) => coverage(p, m)), key = p.id + JSON.stringify(ms.map((m) => ({ ...m, adj: 0, name: 0 }))); if (key !== this.maskKey) { this.maskKey = key; const { w: W, h: H } = cs[0], t = new Uint8Array(W * H * 4); cs.forEach((c, k) => { for (let i = 0; i < W * H; i++) t[i * 4 + k] = c.out[i] }); g.activeTexture(g.TEXTURE3); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, W, H, 0, g.RGBA, g.UNSIGNED_BYTE, t) } G.v4('la', [0, 1, 2, 3].flatMap((i) => MASKKEYS.map(([k]) => (ms[i]?.adj[k] ?? 0) / 100))) }
    const a = src.width / src.height, b = w / h; if (a > b) G.f2('cover', b / a, 1); else G.f2('cover', 1, a / b)
    G.f2('px', o.px ?? 1, o.px ?? 1); G.f('A', o.from ?? e.look); G.f('B', e.look); G.f('wipe', o.wipe ?? 1); G.f('raw', o.raw ? 1 : 0); G.f('split', o.split ?? -1); G.f('show', o.show ?? -9)
    for (const k of KEYS) G.f(k, (o.still && k === 'grain' ? 0 : e.adj[k]) / 100)
    G.v3('band', BANDS.flatMap((_, i) => ['h', 's', 'l'].map((c) => e.adj[`b${i}${c}`] / 100)))
    G.v3('wheel', [0, 1, 2].flatMap((i) => { const x = e.adj[`w${i}x`] / 100, y = e.adj[`w${i}y`] / 100, s = Math.hypot(x, y), t = Math.atan2(x, y); return [0, 1, 2].map((c) => Math.cos(t - c * Math.PI * 2 / 3) * s * .22) }))
    G.draw()
  }
}
