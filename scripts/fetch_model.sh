#!/usr/bin/env bash
# Downloads the open-licence embedding model (DINOv2-small, Apache-2.0, int8 ONNX, ~24 MB) into
# models/ and, if asked, copies it to frontend/public/models/ for the app. Not committed to git.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p models
URL="https://huggingface.co/onnx-community/dinov2-small/resolve/main/onnx/model_int8.onnx"
[ -f models/dinov2-small-int8.onnx ] || curl -L --fail -o models/dinov2-small-int8.onnx "$URL"
shasum -a 256 models/dinov2-small-int8.onnx
# Browser assets: model + onnxruntime-web wasm runtime (both git-ignored, model from public/, runtime from src/assets/ort/).
mkdir -p frontend/public/models frontend/src/assets/ort
cp models/dinov2-small-int8.onnx frontend/public/models/
cp frontend/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs \
   frontend/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm frontend/src/assets/ort/
