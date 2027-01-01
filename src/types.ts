export type Point = [number, number]
export type BandName = 'red' | 'orange' | 'yellow' | 'green' | 'aqua' | 'blue' | 'purple' | 'magenta'
export type Zone = 'shadows' | 'midtones' | 'highlights'
export type Channel = 'rgb' | 'red' | 'green' | 'blue'
export interface Wheel { hue: number; saturation: number; luminance: number }
export type NumericKey = 'exposure' | 'contrast' | 'highlights' | 'shadows' | 'whites' | 'blacks' | 'temperature' | 'tint' | 'saturation' | 'vibrance'
  | 'clarity' | 'texture' | 'dehaze' | 'sharpness' | 'noise_reduction' | 'vignette' | 'grain' | 'grain_size'
export type GlowMode = 'diffusion' | 'bloom' | 'halation'
export interface GlowSet { amount: number; spread: number; range: number; warmth: number; threshold: number; radius: number; opacity: number; saturation: number; protect: number }
/** Each kind of glow keeps its own settings. `where`: the whole photo, or only where a mask asks for it. `spill` lets that light leave the mask. */
export type Glow = Record<GlowMode, GlowSet> & { on: boolean; mode: GlowMode; where: 'all' | 'masks'; spill: boolean }
export type MaskKey = 'exposure' | 'contrast' | 'highlights' | 'shadows' | 'temperature' | 'tint' | 'saturation' | 'clarity' | 'dehaze' | 'glow'
export type MaskType = 'object' | 'brush' | 'shape' | 'linear' | 'radial' | 'brightness' | 'colour'
/** Points are 0..1 of the frame; size is a fraction of the long edge. A stroke with an `area` fills those outlines instead of
 *  following its points. `levels` are the other sizes the same click could mean, from a part to the whole thing. */
export interface Stroke { size: number; feather: number; erase: boolean; points: Point[]; area?: Point[][]; levels?: Point[][][]; level?: number }
export interface Mask {
  id: string; name: string; type: MaskType; on: boolean; invert: boolean; adjust: Partial<Record<MaskKey, number>>
  a: Point; b: Point; feather: number; range: Point; hue: number; width: number; picked: boolean; strokes: Stroke[]
  /** Oval turn in degrees; outlines pushed out or in; how much of the edit shows, 0..100; replaces the layers below in its area. */
  angle?: number; grow?: number; amount?: number; cover?: boolean
}
export type HarmonyName = 'mono' | 'analogous' | 'complementary' | 'split' | 'triad' | 'square'
/** `hue` is the main colour in degrees. With `skin`, colours that look like skin stay. */
export interface Harmony { type: HarmonyName; hue: number; amount: number; skin: boolean }
export type Config = Record<NumericKey, number> & {
  version: 1
  hsl: Record<BandName, Wheel>
  grading: Record<Zone, Wheel> & { balance: number }
  curves: Record<Channel, Point[]>
  masks: Mask[]
  film: string
  film_amount: number
  glow: Glow
  /** Missing in edits kept by versions before 1.6. */
  harmony?: Harmony | null
}
export interface Photo { id: string; name: string; format: string; width: number; height: number; bytes: number; exif: { label: string; value: string }[]; segment: Uint8Array | null; raf: boolean; shot: import('./exif').Shot; film: string | null; measured: Measured; blob: Blob; url: string }
export interface Measured { black_level: number; white_level: number; median_brightness: number; contrast_range: number; average_chroma: number; clipped_shadows_pct: number; clipped_highlights_pct: number; palette: string[]; black_and_white: boolean; casts: Record<Zone, { green_red: number; blue_yellow: number }> }
export interface Analysis {
  main_subject: string; environment: string; category: string; composition: string; lighting: string; colour_palette: string; colour_temperature: string
  contrast: string; dynamic_range: string; shadows_and_highlights: string; mood: string; strengths: string[]
  editing_opportunities: { change: string; why: string }[]; search_queries: string[]
}
export interface Reference { id: string; name: string; url: string; blob: Blob; width: number; height: number; measured: Measured }
export interface Reading {
  style_label: string; summary: string; comparison: string; editing_value: number; scores: Record<string, number>; traits: { name: string; evidence: string }[]
  transfer: { tone: number; shadows_tint: number; midtones_tint: number; highlights_tint: number; saturation: number; colour_bands: number }
  transfer_reason: string; scene_only_colours: string[]; grain: 'none' | 'subtle' | 'medium' | 'strong'; vignette: 'none' | 'subtle' | 'medium' | 'strong'
  local_contrast: 'softer' | 'neutral' | 'stronger'; haze: 'added' | 'neutral' | 'removed'; influence: string; remaining_differences: string[]
}
export interface Report { distance_before: number; distance_after: number; closer_pct: number; explanations: { control: string; value: string; why: string }[]; differences: string[] }
export interface Direction { reference_id: string; config: Config; report: Report; reading: Reading | null; ai_error: string }
export interface PresetFind { found: boolean; kind: string; name: string; detail: string; url: string }
