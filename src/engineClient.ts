import Worker from './worker?worker&inline'

const worker = new Worker(), waiting = new Map<number, [(v: never) => void, (e: Error) => void]>()
let n = 0
worker.onmessage = (e) => { const w = waiting.get(e.data.n); waiting.delete(e.data.n); if (e.data.error) w?.[1](new Error(e.data.error)); else w?.[0](e.data.ok as never) }
worker.onerror = () => { waiting.forEach(([, no]) => no(new Error('The photo engine stopped. Reload the page.'))); waiting.clear() }
export const run = <T,>(op: string, args: object = {}, transfer: Transferable[] = []) => new Promise<T>((yes, no) => { waiting.set(++n, [yes as never, no]); worker.postMessage({ n, op, args }, transfer) })
