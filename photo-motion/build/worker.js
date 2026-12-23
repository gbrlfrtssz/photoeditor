// Runs Depth Anything V2 Small on the photo, off the page's main thread.
import * as ort from 'onnxruntime-web/wasm'
let session
self.onmessage = async ({ data }) => {
  try {
    if (data.model) {
      ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.wasm.wasmBinary = data.wasm
      session = await ort.InferenceSession.create(new Uint8Array(data.model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
      self.postMessage({ ready: true }); return
    }
    const n = 518, x = new Float32Array(3 * n * n), p = data.pixels, mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225]
    for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) x[c * n * n + i] = (p[i * 4 + c] / 255 - mean[c]) / std[c]
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, n, n]) }), d = Float32Array.from(out[session.outputNames[0]].data)
    self.postMessage({ depth: d }, [d.buffer])
  } catch (e) { self.postMessage({ error: String(e?.message ?? e) }) }
}
