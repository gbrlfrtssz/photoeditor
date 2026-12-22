export interface LibRaw {
  open(bytes: Uint8Array, settings: Record<string, unknown>): void
  metadata(full: boolean): { width: number; height: number; flip: number; top_margin: number; left_margin: number; color_data?: { cam_mul: number[] } }
  imageData(): { width: number; height: number; colors: number; bits: number; data: Uint16Array } | undefined
}
export default function init(module: { instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance) => void) => object; print?: (s: string) => void; printErr?: (s: string) => void }): Promise<{ LibRaw: new () => LibRaw }>
