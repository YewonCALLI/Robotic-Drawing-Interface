// Copy the onnxruntime-web WebAssembly runtime into public/ort so the static build (and bridge.py)
// serves it locally; background removal then works without internet.
import { copyFileSync, mkdirSync } from 'node:fs';

const files = ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs'];
mkdirSync('public/ort', { recursive: true });
for (const file of files) copyFileSync(`node_modules/onnxruntime-web/dist/${file}`, `public/ort/${file}`);
console.log(`copied ${files.length} onnxruntime-web files to public/ort/`);
