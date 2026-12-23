// @ts-nocheck
/* Turns one photo and its depth into a moving scene.
 Two layers are drawn: the photo bent into relief, and behind it a copy where the edges of near things are filled in with what surrounds them.
 When the camera moves and uncovers something the photo never saw, the second layer shows. */
const LONG = 960, FAR = 0.2 // work size; how near the far end is, 1 being the nearest point
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))

function resize(src, sw, sh, w, h) { // bilinear
  const o = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const v = clamp(((y + 0.5) * sh) / h - 0.5, 0, sh - 1), y0 = Math.floor(v), y1 = Math.min(sh - 1, y0 + 1), fy = v - y0
    for (let x = 0; x < w; x++) { const u = clamp(((x + 0.5) * sw) / w - 0.5, 0, sw - 1), x0 = Math.floor(u), x1 = Math.min(sw - 1, x0 + 1), fx = u - x0; o[y * w + x] = (src[y0 * sw + x0] * (1 - fx) + src[y0 * sw + x1] * fx) * (1 - fy) + (src[y1 * sw + x0] * (1 - fx) + src[y1 * sw + x1] * fx) * fy }
  }
  return o
}
/** Smallest or largest value in a square around every pixel, in two passes with a sliding window. */
function extreme(src, w, h, r, big) {
  const pass = (a, n, m, at) => {
    const o = new Float32Array(a.length), q = new Int32Array(n + 1)
    for (let j = 0; j < m; j++) {
      let head = 0, tail = 0, k = 0
      for (let i = 0; i < n; i++) {
        while (k < n && k <= i + r) { const v = a[at(k, j)]; while (tail > head && (big ? a[at(q[tail - 1], j)] <= v : a[at(q[tail - 1], j)] >= v)) tail--; q[tail++] = k++ }
        while (q[head] < i - r) head++
        o[at(i, j)] = a[at(q[head], j)]
      }
    }
    return o
  }
  return pass(pass(src, w, h, (i, j) => j * w + i), h, w, (i, j) => i * w + j)
}
/** Fills pixels whose weight is 0 from their nearest neighbours, coarse to fine. `ch` values per pixel. */
function fill(src, weight, w, h, ch) {
  const levels = [{ w, h, c: Float32Array.from(src), a: Float32Array.from(weight) }]
  for (let i = 0; i < w * h; i++) for (let k = 0; k < ch; k++) levels[0].c[i * ch + k] *= weight[i]
  while (Math.max(levels.at(-1).w, levels.at(-1).h) > 1) {
    const p = levels.at(-1), W = Math.max(1, p.w >> 1), H = Math.max(1, p.h >> 1), c = new Float32Array(W * H * ch), a = new Float32Array(W * H)
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const i = y * p.w + x, j = Math.min(H - 1, y >> 1) * W + Math.min(W - 1, x >> 1); a[j] += p.a[i]; for (let k = 0; k < ch; k++) c[j * ch + k] += p.c[i * ch + k] }
    for (let j = 0; j < W * H; j++) if (a[j] > 1) { for (let k = 0; k < ch; k++) c[j * ch + k] /= a[j]; a[j] = 1 }
    levels.push({ w: W, h: H, c, a })
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const p = levels[l], q = levels[l + 1], v = new Float32Array(ch)
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const i = y * p.w + x
      if (p.a[i] >= 1) continue
      const u = clamp((x + 0.5) / 2 - 0.5, 0, q.w - 1), t = clamp((y + 0.5) / 2 - 0.5, 0, q.h - 1), x0 = Math.floor(u), y0 = Math.floor(t), x1 = Math.min(q.w - 1, x0 + 1), y1 = Math.min(q.h - 1, y0 + 1), fx = u - x0, fy = t - y0
      let s = 0; v.fill(0)
      for (const [X, Y, f] of [[x0, y0, (1 - fx) * (1 - fy)], [x1, y0, fx * (1 - fy)], [x0, y1, (1 - fx) * fy], [x1, y1, fx * fy]]) { const j = Y * q.w + X; s += f * q.a[j]; for (let k = 0; k < ch; k++) v[k] += f * q.c[j * ch + k] }
      if (s > 0) { for (let k = 0; k < ch; k++) p.c[i * ch + k] += ((1 - p.a[i]) * v[k]) / s; p.a[i] = 1 }
    }
  }
  return levels[0].c
}

/** Everything that is worked out once for a photo. `raw` is the model's 518 x 518 depth, larger being nearer. */
function prepare(photo, raw) {
  const s = LONG / Math.max(photo.width, photo.height), w = Math.round(photo.width * s), h = Math.round(photo.height * s), n = w * h
  const sorted = Float32Array.from(raw).sort(), lo = sorted[Math.floor(sorted.length * 0.01)], hi = sorted[Math.floor(sorted.length * 0.992)]
  let d = resize(raw, 518, 518, w, h).map((v) => clamp((v - lo) / (hi - lo || 1)))
  // Edges come out soft. Each soft pixel is given to the nearer or the farther side, a little in favour of the nearer.
  for (let k = 0; k < 2; k++) { const a = extreme(d, w, h, 1 + k, false), b = extreme(d, w, h, 1 + k, true); d = d.map((v, i) => (b[i] - a[i] > 0.07 ? (v - a[i] > (b[i] - a[i]) * 0.26 ? b[i] : a[i]) : v)) }
  const R = Math.round(LONG * 0.045), low = extreme(d, w, h, R, false), wide = extreme(d, w, h, 2 * R, false), near2 = extreme(d, w, h, 5, true)
  const hole = new Float32Array(n), ok = new Float32Array(n)
  for (let i = 0; i < n; i++) { hole[i] = d[i] - low[i] > 0.09 ? 1 : 0; ok[i] = hole[i] || d[i] - wide[i] > 0.12 || near2[i] - d[i] > 0.06 ? 0 : 1 }
  const seen = extreme(Float32Array.from(hole, (v, i) => (v || near2[i] - d[i] > 0.06 ? 1 : 0)), w, h, 2, true)
  for (let i = 0; i < n; i++) if (seen[i]) ok[i] = 0
  // Per vertex: whether the relief may tear here, and whether this pixel lies just outside a nearer thing and so carries a trace of its colour.
  const a1 = extreme(d, w, h, 1, false), b1 = extreme(d, w, h, 1, true), edge = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) { edge[i * 2] = clamp((b1[i] - a1[i] - 0.07) / 0.07); edge[i * 2 + 1] = clamp((near2[i] - d[i] - 0.06) / 0.08) }
  const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true })
  x.imageSmoothingQuality = 'high'; x.drawImage(photo, 0, 0, w, h)
  const px = x.getImageData(0, 0, w, h), src = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) { src[i * 4] = px.data[i * 4]; src[i * 4 + 1] = px.data[i * 4 + 1]; src[i * 4 + 2] = px.data[i * 4 + 2]; src[i * 4 + 3] = d[i] }
  const some = ok.some(Boolean), back = fill(src, some ? ok : Float32Array.from(ok, () => 1), w, h, 4), img = new Uint8ClampedArray(n * 4), d2 = new Float32Array(n)
  for (let i = 0; i < n; i++) { const use = hole[i] || (near2[i] - d[i] > 0.06); for (let k = 0; k < 3; k++) img[i * 4 + k] = use ? back[i * 4 + k] : px.data[i * 4 + k]; img[i * 4 + 3] = 255; d2[i] = use ? Math.min(d[i], back[i * 4 + 3]) : d[i] }
  // Tear only where the layer behind really holds what lies next to the edge. Between two petals it does not, so there the relief stretches instead, unless the step is a large one.
  for (let i = 0; i < n; i++) { const far = (v, step) => Math.max(1 - clamp((v - d2[i] - 0.03) / 0.07), clamp((step - 0.18) / 0.12)); edge[i * 2] *= far(a1[i], b1[i] - a1[i]); edge[i * 2 + 1] *= far(d[i], near2[i] - d[i]) }
  return { low, seen, plain: px, photo, w, h, depth: d, depth2: d2, edge, ok, back: new ImageData(img, w, h), rgb: px.data }
}

const VS = `#version 300 es
precision highp float;
in vec2 uv; in float d; in float m; in vec2 e;
uniform vec3 t; uniform vec2 look; uniform float roll, focus, zoom, aspect, relief, time, wind; uniform vec2 crop, pan;
out vec2 q; out vec2 tear;
float wave(vec2 p){ return sin(p.x*5.1+1.7*sin(p.y*3.3))+sin(p.y*6.7+1.3*sin(p.x*4.1+2.)); }
void main(){
  q = uv;
  tear = vec2(e.x, e.y*smoothstep(.0,.012,max(length(t), m*wind)));
  vec2 p = vec2((uv.x-.5)*aspect, .5-uv.y);
  if (m > .002 && wind > 0.) { // gusts travel across the picture; each stem answers in its own time
    float ph = wave(p*.75)*1.1, gust = .55+.45*sin(time*1.7 - p.x*2.6 + .4*ph);
    float a = gust*(.8*sin(time*3.4 - p.x*3.1 + ph) + .3) + .2*sin(time*6.1+ph*2.1) + .06*sin(time*11.+ph*3.7+p.y*14.);
    p += m*wind*vec2(a-.16, -.22*a + .10*sin(time*2.7+ph*1.7));
  }
  float inv = mix(1., mix(${FAR}, 1., d), relief);
  float g = 1. - t.z*inv;
  vec2 v = (p - t.xy*(inv-focus))/g + look;
  float c = cos(roll), s = sin(roll);
  v = mat2(c,s,-s,c)*v*zoom - pan;
  gl_Position = vec4(v/crop*2.*g, (1.-1.6*inv/g*.62)*g, g);
}`
const FS = `#version 300 es
precision highp float;
in vec2 q; in vec2 tear; out vec4 o; uniform sampler2D tex; uniform vec2 size; uniform float scale; uniform bool front, showDepth, showMask; uniform sampler2D info;
void main(){
  o = texture(tex, q);
  float keep = 1.;
  if (front) { // where the relief is pulled apart like rubber, let the layer behind through
    vec2 a = dFdx(q*size), b = dFdy(q*size);
    float lo = length(a), hi = length(b), k = min(lo,hi)/max(max(lo,hi),1e-4);
    keep = 1. - max(smoothstep(.02,.35,tear.x)*(1.-smoothstep(.3,.75,k)), tear.y);
    if (keep < .03) discard;
  }
  vec4 i = texture(info, q);
  if (showDepth) o = vec4(vec3(i.r),1.);
  if (showMask) o.rgb = mix(o.rgb, vec3(.55,.83,.95), i.g*.55);
  o.a = keep;
}`

class Stage {
  constructor(canvas) {
    this.canvas = canvas
    const g = (this.g = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true }))
    if (!g) throw new Error('This browser cannot draw in 3D (WebGL 2). Try Chrome or Edge.')
    const make = (type, text) => { const s = g.createShader(type); g.shaderSource(s, text); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); return s }
    const p = (this.p = g.createProgram())
    g.attachShader(p, make(g.VERTEX_SHADER, VS)); g.attachShader(p, make(g.FRAGMENT_SHADER, FS))
    ;['uv', 'd', 'm', 'e'].forEach((n, i) => g.bindAttribLocation(p, i, n))
    g.linkProgram(p); g.useProgram(p)
    this.u = new Proxy({}, { get: (o, n) => (o[n] ??= g.getUniformLocation(p, n)) })
    this.layers = [0, 1].map(() => ({ vao: g.createVertexArray(), d: g.createBuffer(), m: g.createBuffer(), e: g.createBuffer(), tex: g.createTexture() }))
    this.uv = g.createBuffer(); this.index = [g.createBuffer(), g.createBuffer()]; this.info = g.createTexture()
    g.enable(g.DEPTH_TEST); g.depthFunc(g.LEQUAL); g.enable(g.BLEND); g.blendFuncSeparate(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA, g.ZERO, g.ONE)
    this.aniso = g.getExtension('EXT_texture_filter_anisotropic')
  }
  texture(t, src, mip) {
    const g = this.g
    g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src)
    // Mirrored beyond its edges, so a move that looks past the photo never shows a hard border.
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.MIRRORED_REPEAT); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.MIRRORED_REPEAT)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, mip ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR)
    if (mip) { g.generateMipmap(g.TEXTURE_2D); if (this.aniso) g.texParameterf(g.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4) }
  }
  /** One vertex per depth pixel, and a rim outside the photo. */
  load(scene) {
    const g = this.g, { w, h } = scene, W = w + 2, H = h + 2, uv = new Float32Array(W * H * 2), idx = new Uint32Array((W - 1) * (H - 1) * 6)
    this.scene = scene; this.W = W; this.H = H
    const pos = (i, n) => (i === 0 ? -0.12 : i === n + 1 ? 1.12 : i === 1 ? 0 : i === n ? 1 : (i - 0.5) / n)
    for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++) { uv[k++] = pos(x, w); uv[k++] = pos(y, h) }
    for (let y = 0, k = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const a = y * W + x; idx[k++] = a; idx[k++] = a + W; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = a + W; idx[k++] = a + W + 1 }
    const back = [], far = (i, n) => Math.min(n - 1, i + 2)
    for (let y = 0; y < H - 1; y += 2) for (let x = 0; x < W - 1; x += 2) { const a = y * W + x, b = y * W + far(x, W), c = far(y, H) * W + x, e = far(y, H) * W + far(x, W); back.push(a, c, b, b, c, e) }
    this.counts = [back.length, idx.length]
    g.bindBuffer(g.ARRAY_BUFFER, this.uv); g.bufferData(g.ARRAY_BUFFER, uv, g.STATIC_DRAW)
    this.layers.forEach((l, i) => {
      g.bindVertexArray(l.vao)
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.index[i]); g.bufferData(g.ELEMENT_ARRAY_BUFFER, i ? idx : new Uint32Array(back), g.STATIC_DRAW)
      g.bindBuffer(g.ARRAY_BUFFER, this.uv); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0)
      g.bindBuffer(g.ARRAY_BUFFER, l.d); g.bufferData(g.ARRAY_BUFFER, this.rim(i ? scene.depth : scene.depth2), g.STATIC_DRAW); g.enableVertexAttribArray(1); g.vertexAttribPointer(1, 1, g.FLOAT, false, 0, 0)
      if (i) { g.bindBuffer(g.ARRAY_BUFFER, l.e); g.bufferData(g.ARRAY_BUFFER, this.rim(scene.edge, 2), g.STATIC_DRAW); g.enableVertexAttribArray(3); g.vertexAttribPointer(3, 2, g.FLOAT, false, 0, 0) }
      g.bindBuffer(g.ARRAY_BUFFER, l.m); g.enableVertexAttribArray(2); g.vertexAttribPointer(2, 1, g.FLOAT, false, 0, 0)
    })
    this.texture(this.layers[1].tex, scene.photo, true); this.texture(this.layers[0].tex, scene.back, true)
    this.mask(new Float32Array(w * h))
  }
  rim(a, k = 1) { const { W, H } = this, { w, h } = this.scene, o = new Float32Array(W * H * k); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let j = 0; j < k; j++) o[(y * W + x) * k + j] = a[(clamp(y - 1, 0, h - 1) * w + clamp(x - 1, 0, w - 1)) * k + j]; return o }
  /** Where the wind acts, 0..1. The layer behind only moves where it is itself part of what moves. */
  mask(m) {
    const g = this.g, { w, h, ok, depth } = this.scene, back = fill(m, ok, w, h, 1), px = new Uint8ClampedArray(w * h * 4)
    ;[back, m].forEach((v, i) => { g.bindBuffer(g.ARRAY_BUFFER, this.layers[i].m); g.bufferData(g.ARRAY_BUFFER, this.rim(v), g.DYNAMIC_DRAW) })
    for (let i = 0; i < w * h; i++) { px[i * 4] = depth[i] * 255; px[i * 4 + 1] = m[i] * 255; px[i * 4 + 3] = 255 }
    this.texture(this.info, new ImageData(px, w, h), false)
  }
  draw(s, cam) {
    const g = this.g, u = this.u, { photo } = this.scene, A = photo.width / photo.height
    g.viewport(0, 0, this.canvas.width, this.canvas.height); g.clearColor(0, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT)
    g.uniform3f(u.t, ...cam.t); g.uniform2f(u.look, ...cam.look); g.uniform1f(u.roll, cam.roll); g.uniform1f(u.focus, cam.focus); g.uniform1f(u.zoom, cam.zoom)
    g.uniform1f(u.aspect, A); g.uniform1f(u.relief, s.relief); g.uniform1f(u.time, cam.time); g.uniform1f(u.wind, s.wind * 0.0006)
    g.uniform2f(u.crop, cam.crop[0], cam.crop[1]); g.uniform2f(u.pan, cam.pan[0], cam.pan[1])
    g.uniform2f(u.size, photo.width, photo.height); g.uniform1f(u.scale, (this.canvas.height / photo.height / cam.crop[1]) )
    g.uniform1i(u.showDepth, s.showDepth ? 1 : 0); g.uniform1i(u.showMask, s.showMask ? 1 : 0); g.uniform1i(u.tex, 0); g.uniform1i(u.info, 1)
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, this.info); g.activeTexture(g.TEXTURE0)
    this.layers.forEach((l, i) => { if (i) g.clear(g.DEPTH_BUFFER_BIT); g.uniform1i(u.front, i); g.bindTexture(g.TEXTURE_2D, l.tex); g.bindVertexArray(l.vao); g.drawElements(g.TRIANGLES, this.counts[i], g.UNSIGNED_INT, 0) })
  }
}

/** Steady pace with a soft start and stop, like someone walking. 0..1 */
const pace = (x) => { const e = 0.16, v = 1 / (1 - e); return x < e ? (v * x * x) / (2 * e) : x > 1 - e ? 1 - (v * (1 - x) ** 2) / (2 * e) : v * (x - e / 2) }
const invAt = (scene, s, d) => 1 + (FAR + (1 - FAR) * d - 1) * s.relief
/** Where the camera is `time` seconds in. Units: 1 is the height of the photo, and the distance to its nearest point. */
function camera(scene, s, time) {
  const k = pace(clamp(time / s.secs)), amt = s.distance / 100, t = [0, 0, 0], look = [0, 0], walk = (s.walk / 100) * 0.011
  if (s.move === 'left') t[0] = (0.5 - k) * 0.2 * amt; if (s.move === 'right') t[0] = (k - 0.5) * 0.2 * amt
  if (s.move === 'forward') t[2] = k * 0.36 * amt; if (s.move === 'back') t[2] = (1 - k) * 0.36 * amt
  if (s.move === 'backleft') { t[2] = (1 - k) * 0.28 * amt; t[0] = (0.5 - k) * 0.15 * amt }
  // Two steps a second: up and down on each step, side to side over two, and a hand that is never quite still.
  const w = 2 * Math.PI, still = s.move === 'still' ? 0.35 : 1
  t[1] += walk * still * (0.75 * Math.cos(w * 1.75 * time) + 0.4 * Math.sin(w * 0.43 * time + 1)); t[0] += walk * still * (0.8 * Math.sin(w * 0.875 * time) + 0.45 * Math.sin(w * 0.31 * time + 2))
  look[0] = walk * 0.28 * Math.sin(w * 0.52 * time + 0.7); look[1] = walk * 0.3 * Math.sin(w * 0.67 * time + 2.1)
  return { t, look, roll: walk * 0.28 * Math.sin(w * 0.875 * time + 0.4), time, focus: invAt(scene, s, s.focus) }
}
/** The crop is chosen once for the whole clip, just tight enough that no frame looks past the photo. */
function frame(scene, s) {
  const A = scene.photo.width / scene.photo.height, want = s.shape === 'original' ? A : s.shape
  const tight = s.tight || 1, crop = (want < A ? [want, 1] : [A, A / want]).map((v) => v / tight), room = [(A - crop[0]) / 2, (1 - crop[1]) / 2]
  let need = 1
  const { w, h, depth } = scene, edge = []
  for (let i = 0; i < 40; i++) { const f = (i + 0.5) / 40; edge.push([0, f, depth[Math.floor(f * h) * w]], [1, f, depth[Math.floor(f * h) * w + w - 1]], [f, 0, depth[Math.floor(f * w)]], [f, 1, depth[(h - 1) * w + Math.floor(f * w)]]) }
  for (let j = 0; j <= 30; j++) {
    const c = camera(scene, s, (j / 30) * s.secs)
    for (const [x, y, d] of edge) {
      const inv = invAt(scene, s, d), g = 1 - c.t[2] * inv, X = ((x - 0.5) * A - c.t[0] * (inv - c.focus)) / g + c.look[0], Y = (0.5 - y - c.t[1] * (inv - c.focus)) / g + c.look[1]
      // Only sides that the crop touches can show an edge.
      if ((x === 0 || x === 1) && room[0] < 0.02) need = Math.max(need, A / 2 / Math.max(0.05, Math.abs(X))); if ((y === 0 || y === 1) && room[1] < 0.02) need = Math.max(need, 0.5 / Math.max(0.05, Math.abs(Y)))
    }
  }
  const zoom = Math.min(1.3, need + (s.walk ? 0.004 : 0)), free = [Math.max(0, (A * zoom - crop[0]) / 2 - 0.01), Math.max(0, (zoom - crop[1]) / 2 - 0.01)]
  // Either where the crop was dragged to, -1..1, or the point of the photo to keep in the middle, 0..1.
  const pan = s.centre ? [clamp((s.centre[0] - 0.5) * A * zoom, -free[0], free[0]), clamp((0.5 - s.centre[1]) * zoom, -free[1], free[1])] : [s.pan[0] * free[0], s.pan[1] * free[1]]
  return { zoom, crop, pan, free, aspect: want }
}
export { fill, prepare, Stage, camera, frame, clamp }
