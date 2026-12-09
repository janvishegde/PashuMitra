// Copies the onnxruntime-web runtime files the app imports (src/assets/ort is git-ignored).
import { copyFileSync, mkdirSync } from 'node:fs'
mkdirSync('src/assets/ort', { recursive: true })
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  copyFileSync(`node_modules/onnxruntime-web/dist/${f}`, `src/assets/ort/${f}`)
}
