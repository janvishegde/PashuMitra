import ortMjsUrl from '../assets/ort/ort-wasm-simd-threaded.mjs?url'
import ortWasmUrl from '../assets/ort/ort-wasm-simd-threaded.wasm?url'
import type { Embedder } from './identification'

export const MODEL_URL = '/models/dinov2-small-int8.onnx'
const MEAN = [0.485, 0.456, 0.406]
const STD = [0.229, 0.224, 0.225]
export const INPUT_SIZE = 224

/** RGBA pixels (size x size) to a normalised CHW float tensor, as DINOv2 expects. */
export function toChw(rgba: Uint8ClampedArray | Uint8Array, size = INPUT_SIZE): Float32Array {
  const out = new Float32Array(3 * size * size)
  const plane = size * size
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) out[c * plane + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / STD[c]
  }
  return out
}

export function l2Normalise(v: ArrayLike<number>): number[] {
  const arr = Array.from(v)
  const norm = Math.sqrt(arr.reduce((s, x) => s + x * x, 0)) || 1
  return arr.map((x) => x / norm)
}

/**
 * Runs the open-licence DINOv2-small model in the browser (onnxruntime-web, WASM). Returns
 * null when the model file or runtime is missing, so the app says "unavailable" instead of
 * guessing. Its accuracy on muzzles is UNKNOWN until real photos are scored (MV-3.3).
 */
export const onnxEmbedder: Embedder = (() => {
  let sessionPromise: Promise<{ run: (f: Record<string, unknown>) => Promise<Record<string, { data: Float32Array }>>; ort: typeof import('onnxruntime-web/wasm') } | null> | null = null

  async function load() {
    try {
      const res = await fetch(MODEL_URL, { method: 'HEAD' })
      if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) return null
      const ort = await import('onnxruntime-web/wasm')
      ort.env.wasm.wasmPaths = { mjs: ortMjsUrl, wasm: ortWasmUrl }
      ort.env.wasm.numThreads = 1
      const session = await ort.InferenceSession.create(MODEL_URL, { executionProviders: ['wasm'] })
      return { run: (f: Record<string, unknown>) => session.run(f as never) as never, ort }
    } catch (err) {
      console.warn('onnx model load failed', err)
      return null
    }
  }

  return {
    name: 'dinov2-small-int8 (unvalidated on muzzles)',
    async embed(image: Blob) {
      sessionPromise ??= load()
      const s = await sessionPromise
      if (!s) return null
      try {
        const bitmap = await createImageBitmap(image)
        const canvas = new OffscreenCanvas(INPUT_SIZE, INPUT_SIZE)
        const ctx = canvas.getContext('2d')
        if (!ctx) return null
        ctx.drawImage(bitmap, 0, 0, INPUT_SIZE, INPUT_SIZE)
        const rgba = ctx.getImageData(0, 0, INPUT_SIZE, INPUT_SIZE).data
        const input = new s.ort.Tensor('float32', toChw(rgba), [1, 3, INPUT_SIZE, INPUT_SIZE])
        const out = await s.run({ pixel_values: input })
        return l2Normalise(out.last_hidden_state.data.slice(0, 384)) // CLS token
      } catch (err) {
        console.warn('onnx embed failed', err)
        return null
      }
    },
  }
})()
