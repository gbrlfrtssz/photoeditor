/* The photo edit, on moving pictures. It runs on the graphics card (WebGL 2), because the photo engine needs up to half a second for one frame.
   Tone, colour, curves and film are not written again here: the photo engine makes its colour table (engine.ts, `table`) and this only looks colours up in it,
   so a look gives a video the colours it gives a photo. Detail, glow, vignette and grain follow engine.ts and scatter.ts step by step, with the same names and numbers.
   Two things differ on purpose: the grain is new on every frame, as on film, and there are no masks. */
import { run } from '../engineClient'
import { neutral } from '../config'
import type { Config } from '../types'

const N = 40, GRAIN = 1024
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
out vec4 o;
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float sm(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
`
/** Averages whole blocks of pixels, as `resize` does. */
const AREA = HEAD + `uniform sampler2D a; uniform ivec2 from,to;
void main(){ivec2 p=ivec2(gl_FragCoord.xy),q=p*from/to,e=max(q+1,(p+1)*from/to);vec3 s=vec3(0);for(int y=q.y;y<e.y;y++)for(int x=q.x;x<e.x;x++)s+=texelFetch(a,ivec2(x,y),0).rgb;o=vec4(s/float((e.x-q.x)*(e.y-q.y)),1);}`
const BLUR = HEAD + `uniform sampler2D a; uniform ivec2 dir,size; uniform float sigma;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);int r=max(1,int(ceil(sigma*3.)));vec3 s=vec3(0);float n=0.;for(int i=-r;i<=r;i++){float w=exp(-float(i*i)/(2.*sigma*sigma));s+=texelFetch(a,clamp(p+dir*i,ivec2(0),size-1),0).rgb*w;n+=w;}o=vec4(s/n,1);}`
/** Colour noise is blurred away; brightness noise is smoothed only where neighbours are alike. */
const CLEAN = HEAD + `uniform sampler2D a,b; uniform ivec2 size; uniform int R; uniform float v,amt;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);float c=luma(texelFetch(a,p,0).rgb),s=0.,n=0.;
for(int y=-R;y<=R;y++)for(int x=-R;x<=R;x++){float u=luma(texelFetch(a,clamp(p+ivec2(x,y),ivec2(0),size-1),0).rgb),e=(u-c)/v,q=1./(1.+e*e*e*e);s+=u*q;n+=q;}
float l=c+(s/n-c)*amt;vec3 B=texture(b,gl_FragCoord.xy/vec2(size)).rgb;float m=luma(B),r=l+B.r-m,g=l+B.b-m;o=vec4(clamp(vec3(r,(l-.2126*r-.0722*g)/.7152,g),0.,1.),1);}`
const LOOK = HEAD + `uniform sampler2D a,wide,t1,t2,sp; uniform sampler3D lut; uniform vec2 size; uniform float clarity,texture_,dehaze,sharp; uniform bool toned;
void main(){vec2 uv=gl_FragCoord.xy/size;vec3 c=texelFetch(a,ivec2(gl_FragCoord.xy),0).rgb;float l=luma(c),add=0.;
float w=(clarity!=0.||dehaze!=0.)?luma(texture(wide,uv).rgb):0.;
if(clarity!=0.)add+=(l-w)*clarity*.8*max(0.,1.-pow(2.*l-1.,2.));
if(texture_!=0.)add+=(luma(texture(t1,uv).rgb)-luma(texture(t2,uv).rgb))*texture_*1.2;
if(sharp!=0.)add+=(l-luma(texture(sp,uv).rgb))*sharp*2.;
if(dehaze!=0.){float k=dehaze*.4*w;c=(c-k)/max(1.-k,.05);float m=luma(c);c=m+(c-m)*(1.+dehaze*.2);}
c=clamp(c+add,0.,1.);if(toned)c=texture(lut,(c*${N - 1}.+.5)/${N}.).rgb;o=vec4(c,1);}`
/** Step 1 of the glow: how much light each part of the picture gives off, on a small grid. */
const LIGHT = HEAD + `uniform sampler2D a; uniform ivec2 size; uniform int f; uniform float low,full,extra; uniform bool mist,film;
void main(){ivec2 q=ivec2(gl_FragCoord.xy)*f,e=min(q+f,size);vec3 s=vec3(0);for(int y=q.y;y<e.y;y++)for(int x=q.x;x<e.x;x++){vec3 c=texelFetch(a,ivec2(x,y),0).rgb;
float y0=luma(c),key=mist?y0:.7*max(c.r,max(c.g,c.b))+.3*y0,k=sm(low,full,key);if(k>0.)s+=pow(c,vec3(2.2))*k*(1.+extra*pow(sm(.86,1.,key),2.));}
s/=float((e.x-q.x)*(e.y-q.y));o=vec4(film?vec3(dot(s,vec3(.55,.35,.1))):s,1);}`
/** Step 2: the core and the wider veils, tinted. */
const VEIL = HEAD + `uniform sampler2D v0,v1,v2; uniform vec2 size; uniform vec3 w,tint; uniform float gain,sat; uniform bool film;
void main(){vec2 u=gl_FragCoord.xy/size;vec3 c=texture(v0,u).rgb*w.x+texture(v1,u).rgb*w.y;if(w.z>0.)c+=texture(v2,u).rgb*w.z;
if(!film){float l=luma(c);c=max(vec3(0),l+(c-l)*sat);}o=vec4(c*tint*gain,1);}`
/** Step 3, then vignette and grain, and the original beside it when the two are compared. */
const LAST = HEAD + `uniform sampler2D a,was,map,noise; uniform ivec2 size,grid; uniform vec2 step_,cells,shift; uniform float split,vig,amp,low,full,guard,lost,show; uniform bool glow,mist,film,flip;
float hash(uvec2 p,uint k){uint z=(p.x*1597334677u)^(p.y*3812015801u)^(k*2654435769u);z^=z>>15;z*=2246822507u;z^=z>>13;return float(z>>8)/16777216.;}
vec3 soft(vec2 t){vec2 c=floor(t),e=t-c-.5;vec3 X=vec3(.5*(.5-e.x)*(.5-e.x),.75-e.x*e.x,.5*(.5+e.x)*(.5+e.x)),Y=vec3(.5*(.5-e.y)*(.5-e.y),.75-e.y*e.y,.5*(.5+e.y)*(.5+e.y));vec3 s=vec3(0);
for(int y=0;y<3;y++)for(int x=0;x<3;x++)s+=texelFetch(map,clamp(ivec2(c)+ivec2(x-1,y-1),ivec2(0),grid-1),0).rgb*X[x]*Y[y];return s;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy);if(flip)p.y=size.y-1-p.y;vec2 at=vec2(p)+.5;
if(at.x<split*float(size.x)){o=vec4(texelFetch(was,p,0).rgb,1);return;}
vec3 c=texelFetch(a,p,0).rgb;
if(glow){vec3 v=soft(at*step_),L=pow(c,vec3(2.2));float top=max(c.r,max(c.g,c.b)),y=luma(c),key=mist?y:.7*top+.3*y,g=sm(low,full,key),here=luma(L),k=1.,keep=1.;
if(film){float h=v.r/(v.r+1.2*here+1e-6);k=h*h*(1.-.85*g);}else if(mist)keep=1.-min(.9,lost)*g;else{float n=luma(v);k=n/(n+.7*here+1e-6);}
float peak=max(v.r,max(v.g,v.b))*k,room=(1.-guard*pow(top,2.2))/(1.+guard*peak);vec3 net=v*k-L*(1.-keep);net=mix(net,net*room,step(vec3(0),net));
vec3 now=pow(clamp(L+net*show,0.,1.),vec3(1./2.2)),by=abs(now-c);vec3 z=vec3(hash(uvec2(p),1u),hash(uvec2(p),2u),hash(uvec2(p),3u))-.5;c=mix(c,now+z*.0035,step(vec3(.3/255.),by));}
if(vig!=0.){vec2 d=(at/vec2(size)-.5)*2.;float k=sm(.35,1.05,sqrt(dot(d,d)/2.))*abs(vig);c=vig<0.?c*(1.-k):c+(1.-c)*k;}
if(amp>0.){float z=texture(noise,(at/vec2(size)*cells+shift)/${GRAIN}.).r;c+=z*amp*(1.-.6*abs(2.*luma(c)-1.));}
o=vec4(clamp(c,0.,1.),1);}`
const SRC = { AREA, BLUR, CLEAN, LOOK, LIGHT, VEIL, LAST }
const VERT = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0,1);}`

interface Tex { t: WebGLTexture; f: WebGLFramebuffer | null; w: number; h: number }
type Prog = { p: WebGLProgram; at: Map<string, [WebGLUniformLocation, number]> }
const plain = neutral(), toneKey = (c: Config) => JSON.stringify([c.exposure, c.contrast, c.highlights, c.shadows, c.whites, c.blacks, c.temperature, c.tint, c.saturation, c.vibrance, c.hsl, c.grading, c.curves, c.film, c.film_amount, c.harmony ?? null])
const NO_TONE = toneKey(plain)
const lumaOf = (v: number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
function noise() { // repeatable normal noise
  let a = 0x9e3779b9
  const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return Float32Array.from({ length: GRAIN * GRAIN }, () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.283185 * rnd()))
}

export type Drawable = HTMLVideoElement | VideoFrame | OffscreenCanvas | HTMLCanvasElement | ImageBitmap
export class Grader {
  private g: WebGL2RenderingContext
  private progs = new Map<string, Prog>()
  private bufs = new Map<string, Tex>()
  private src: Tex
  private lut: WebGLTexture
  private grain: WebGLTexture
  private c: Config = plain
  private key = NO_TONE // the tone the table on the card belongs to
  private toned = false
  private pump: Promise<void> | null = null
  /** Called when a new colour table has arrived, so a paused picture can be drawn again. */
  onTable = () => {}
  constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas) {
    const g = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null
    if (!g || !(g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float'))) throw new Error('This browser cannot edit video here, because it needs WebGL 2. Try an up-to-date Chrome, Edge or Safari.')
    this.g = g
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1); g.bindVertexArray(g.createVertexArray())
    this.src = { t: this.tex(g.LINEAR), f: null, w: 0, h: 0 }
    this.lut = g.createTexture()!; g.bindTexture(g.TEXTURE_3D, this.lut)
    for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T, g.TEXTURE_WRAP_R]) g.texParameteri(g.TEXTURE_3D, k, g.CLAMP_TO_EDGE)
    g.texParameteri(g.TEXTURE_3D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_3D, g.TEXTURE_MAG_FILTER, g.LINEAR)
    g.texImage3D(g.TEXTURE_3D, 0, g.RGB16F, 1, 1, 1, 0, g.RGB, g.FLOAT, new Float32Array(3))
    this.grain = this.tex(g.LINEAR, g.REPEAT); g.texImage2D(g.TEXTURE_2D, 0, g.R16F, GRAIN, GRAIN, 0, g.RED, g.FLOAT, noise())
  }
  private tex(filter: number, wrap: number = this.g.CLAMP_TO_EDGE) {
    const g = this.g, t = g.createTexture()!
    g.bindTexture(g.TEXTURE_2D, t)
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, filter], [g.TEXTURE_MAG_FILTER, filter], [g.TEXTURE_WRAP_S, wrap], [g.TEXTURE_WRAP_T, wrap]]) g.texParameteri(g.TEXTURE_2D, k, v)
    return t
  }
  private buf(name: string, w: number, h: number): Tex {
    const old = this.bufs.get(name), g = this.g
    if (old?.w === w && old.h === h) return old
    if (old) { g.deleteTexture(old.t); g.deleteFramebuffer(old.f) }
    const t = this.tex(g.LINEAR), f = g.createFramebuffer()
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, w, h, 0, g.RGBA, g.HALF_FLOAT, null)
    g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0)
    const made = { t, f, w, h }
    this.bufs.set(name, made)
    return made
  }
  private prog(name: keyof typeof SRC): Prog {
    const old = this.progs.get(name)
    if (old) return old
    const g = this.g, p = g.createProgram()!
    for (const [type, text] of [[g.VERTEX_SHADER, VERT], [g.FRAGMENT_SHADER, SRC[name]]] as const) { const s = g.createShader(type)!; g.shaderSource(s, text); g.compileShader(s); g.attachShader(p, s); if (!g.getShaderParameter(s, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(`The video engine could not start (${name}: ${g.getShaderInfoLog(s)})`) }
    g.linkProgram(p)
    const at: Prog['at'] = new Map()
    for (let i = 0, n = g.getProgramParameter(p, g.ACTIVE_UNIFORMS) ?? 0; i < n; i++) { const u = g.getActiveUniform(p, i)!; at.set(u.name, [g.getUniformLocation(p, u.name)!, u.type]) }
    const made = { p, at }
    this.progs.set(name, made)
    return made
  }
  /** One step: fills `to` (or the canvas) with a shader. Pictures, numbers and switches are told apart by what the shader expects. */
  private pass(name: keyof typeof SRC, to: Tex | null, w: number, h: number, set: Record<string, Tex | WebGLTexture | number | boolean | number[]>) {
    const g = this.g, { p, at } = this.prog(name)
    g.useProgram(p); g.bindFramebuffer(g.FRAMEBUFFER, to?.f ?? null); g.viewport(0, 0, w, h)
    let unit = 0
    for (const [k, v] of Object.entries(set)) {
      const u = at.get(k)
      if (!u) continue
      const [l, type] = u
      if (type === g.SAMPLER_2D || type === g.SAMPLER_3D) { g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(type === g.SAMPLER_3D ? g.TEXTURE_3D : g.TEXTURE_2D, v instanceof WebGLTexture ? v : (v as Tex).t); g.uniform1i(l, unit++) }
      else if (type === g.FLOAT) g.uniform1f(l, v as number)
      else if (type === g.INT) g.uniform1i(l, v as number)
      else if (type === g.BOOL) g.uniform1i(l, v ? 1 : 0)
      else if (type === g.FLOAT_VEC2) g.uniform2fv(l, v as number[])
      else if (type === g.FLOAT_VEC3) g.uniform3fv(l, v as number[])
      else if (type === g.INT_VEC2) g.uniform2iv(l, v as number[])
    }
    g.activeTexture(g.TEXTURE0)
    g.drawArrays(g.TRIANGLES, 0, 3)
  }
  private area(name: string, a: Tex, w: number, h: number) { const b = this.buf(name, w, h); this.pass('AREA', b, w, h, { a, from: [a.w, a.h], to: [w, h] }); return b }
  /** The same blur as the photo engine: wide ones run on a reduced copy, which is read back smoothly. */
  private blur(name: string, a: Tex, sigma: number): Tex {
    const f = Math.max(1, Math.floor(sigma / 3)), w = Math.max(1, Math.floor(a.w / f)), h = Math.max(1, Math.floor(a.h / f)), from = f > 1 ? this.area(name + '-', a, w, h) : a, s = sigma / f, x = this.buf(name + 'x', w, h), y = this.buf(name + 'y', w, h)
    this.pass('BLUR', x, w, h, { a: from, dir: [1, 0], size: [w, h], sigma: s }); this.pass('BLUR', y, w, h, { a: x, dir: [0, 1], size: [w, h], sigma: s })
    return y
  }

  /** The edit to draw with. Its colour table is fetched in the background, always the newest one; until then the last one stays. */
  set(c: Config) { this.c = c; if (!this.pump && toneKey(c) !== this.key) this.pump = this.fetch().finally(() => { this.pump = null }) }
  private async fetch() {
    while (toneKey(this.c) !== this.key) {
      const want = toneKey(this.c), t = await run<Float32Array | null>('table', { config: { ...this.c, masks: [] } }), g = this.g
      if (t) { g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_3D, this.lut); g.texImage3D(g.TEXTURE_3D, 0, g.RGB16F, N, N, N, 0, g.RGB, g.FLOAT, t) }
      this.toned = !!t; this.key = want
      this.onTable()
    }
  }
  /** For a finished file or a small picture, which may not be drawn with a table that is still on its way. */
  async ready(c: Config) { this.set(c); await this.pump }

  /** Draws one frame at w x h. `seconds` picks the grain. Left of `split` (0..1) the original shows. */
  draw(from: Drawable, fw: number, fh: number, w: number, h: number, seconds: number, split = 0) {
    const g = this.g, c = this.c, long = Math.max(w, h)
    if (g.isContextLost()) return
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h }
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.src.t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, from as TexImageSource)
    this.src.w = fw; this.src.h = fh
    const was = w === fw && h === fh ? this.src : this.area('in', this.src, w, h), size = [w, h]
    if (split >= 1) return this.pass('LAST', null, w, h, { a: was, was, map: was, noise: this.grain, size, split: 1, flip: true })
    let p = was
    if (c.noise_reduction) {
      const k = c.noise_reduction / 100, b = this.blur('nr', p, Math.max(0.6, (long / 1200) * (0.5 + 2 * k))), to = this.buf('clean', w, h)
      this.pass('CLEAN', to, w, h, { a: p, b, size, R: Math.max(1, Math.min(4, Math.round(long / 1400))), v: (10 + 45 * k) / 255, amt: 0.4 + 0.6 * k }); p = to
    }
    if (c.clarity || c.texture || c.dehaze || c.sharpness || this.toned) {
      const to = this.buf('look', w, h), wide = c.clarity || c.dehaze ? this.blur('wide', p, Math.max(1, long * 0.02)) : p, t1 = c.texture ? this.blur('t1', p, Math.max(0.5, long * 0.0005)) : p, t2 = c.texture ? this.blur('t2', p, Math.max(1, long * 0.003)) : p, sp = c.sharpness ? this.blur('sp', p, Math.max(0.5, long * 0.0004)) : p
      this.pass('LOOK', to, w, h, { a: p, wide, t1, t2, sp, lut: this.lut, size, clarity: c.clarity / 100, texture_: c.texture / 100, dehaze: c.dehaze / 100, sharp: c.sharpness / 100, toned: this.toned }); p = to
    }
    const s = c.glow[c.glow.mode], film = c.glow.mode === 'halation', mist = c.glow.mode === 'diffusion', power = s.amount / 100, glow = c.glow.on && c.glow.where === 'all' && power > 0 && s.opacity > 0
    const low = (s.threshold / 100) * 0.97, full = low + 0.015 + (1 - low) * (1 - s.range / 100) * 0.97
    let map = p, grid = [1, 1], step = [0, 0]
    if (glow) {
      const k = Math.min(1, 1600 / long), m = k < 1 ? this.area('small', p, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))) : p, f = Math.max(1, Math.ceil(Math.max(m.w, m.h) / 800)), gw = Math.ceil(m.w / f), gh = Math.ceil(m.h / f), light = this.buf('light', gw, gh)
      this.pass('LIGHT', light, gw, gh, { a: m, size: [m.w, m.h], f, low, full, extra: mist ? 0.5 : film ? 3 : 2.5, mist, film })
      const sp = s.spread / 100, core = 0.0015 * 30 ** (s.radius / 100), unit = Math.max(gw, gh), t = s.warmth / 100, sat = s.saturation / 100
      const veils = (film ? [[1, 1 - 0.5 * sp], [1 + 3.5 * sp, 0.5 * sp]] : [[1, 1 - 0.75 * sp], [1 + 2.5 * sp, 0.15 + 0.25 * sp], [1 + 9 * sp, 0.5 * sp]]).filter((v) => v[1] > 0.01), sum = veils.reduce((a, v) => a + v[1], 0)
      const v = veils.map(([q], i) => this.blur('v' + i, light, Math.max(1, Math.min(0.16, core * q) * unit)))
      let tint: number[]
      if (film) { const mid = [1, 0.25, 0.05], end = t < 0 ? [1, 0.56, 0.12] : [1, 0.07, 0.025], q = mid.map((x, i) => x + (end[i] - x) * Math.abs(t)), l = lumaOf(q); tint = q.map((x) => Math.max(0, l + (x - l) * sat)) }
      else { const q = [1 + 0.4 * t, 1 + 0.02 * t, 1 - 0.5 * t], l = lumaOf(q); tint = q.map((x) => x / l) }
      map = this.buf('map', gw, gh); grid = [gw, gh]; step = [m.w / w / f, m.h / h / f]
      this.pass('VEIL', map, gw, gh, { v0: v[0], v1: v[1] ?? v[0], v2: v[2] ?? v[0], size: [gw, gh], w: [0, 1, 2].map((i) => (veils[i]?.[1] ?? 0) / sum), tint, gain: power * (1 + 0.7 * sp) * (film ? 5 : mist ? 1 : 2), sat, film })
    }
    const fine = 3000 / (1 + (c.grain_size / 100) * 4), cells = Math.min(fine, long), q = Math.round(seconds * 1000)
    this.pass('LAST', null, w, h, { a: p, was, map, noise: this.grain, size, grid, step_: step, split, flip: true, glow, mist, film, low, full, guard: s.protect / 100, lost: mist ? Math.min(0.85, 0.6 * power) : 0, show: s.opacity / 100,
      vig: c.vignette / 100, amp: (c.grain / 100) * 0.11 * Math.max(0.35, cells / fine), cells: [Math.max(2, Math.round((w / long) * cells)), Math.max(2, Math.round((h / long) * cells))], shift: [Math.floor(q * 0.61803 * 397) % GRAIN, Math.floor(q * 0.75488 * 631) % GRAIN] })
  }
  /** Waits for the card, so a speed test measures the drawing and not the asking. */
  finish() { this.g.readPixels(0, 0, 1, 1, this.g.RGBA, this.g.UNSIGNED_BYTE, new Uint8Array(4)) }
  free() { this.g.getExtension('WEBGL_lose_context')?.loseContext() }
}
