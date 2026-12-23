// Runs any of the page's small networks off the main thread, one request at a time.
import * as ort from 'onnxruntime-web/wasm'
const nets = {}
let queue = Promise.resolve()
self.onmessage = ({ data }) => { queue = queue.then(() => work(data)) }
async function work({ id, wasm, name, model, feeds }) {
  try {
    if (wasm) { ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.wasm.wasmBinary = wasm }
    if (model) { nets[name] = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all', extra: { session: { disable_quant_qdq: '1' } } }); self.postMessage({ id }); return }
    if (!feeds) { self.postMessage({ id }); return }
    const net = nets[name], out = await net.run(Object.fromEntries(Object.entries(feeds).map(([k, [d, dims]]) => [k === '0' ? net.inputNames[0] : k, new ort.Tensor('float32', d, dims)]))), r = net.outputNames.map((n) => Float32Array.from(out[n].data))
    self.postMessage({ id, out: r }, r.map((x) => x.buffer))
  } catch (e) { self.postMessage({ id, error: String(e?.message ?? e) }) }
}
