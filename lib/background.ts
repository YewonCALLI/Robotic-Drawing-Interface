/**
 * Background removal in the browser with U²-Net (u2netp, Apache-2.0) on onnxruntime-web (MIT).
 * The model and the WebAssembly runtime are served from this site (public/models, public/ort),
 * so it works offline and the photo never leaves the device.
 */
import type { InferenceSession } from 'onnxruntime-web';

const MODEL_URL = '/models/u2netp.onnx';
const SIZE = 320; // the model's input resolution
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
/** Keep the cut-out photo at a sensible size; the character grid is far coarser anyway. */
const MAX_SIDE = 1600;

let session: Promise<{ ort: typeof import('onnxruntime-web'); session: InferenceSession }> | null = null;

function loadModel() {
  session ??= (async () => {
    const ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.wasmPaths = '/ort/';
    // Threads need a cross-origin-isolated page; fall back to one thread otherwise.
    ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    const created = await ort.InferenceSession.create(MODEL_URL, { executionProviders: ['wasm'] });
    return { ort, session: created };
  })().catch((error) => {
    session = null; // allow a retry
    throw error;
  });
  return session;
}

/** Returns a canvas of the photo with the background made transparent. */
export async function removeBackground(image: HTMLImageElement): Promise<HTMLCanvasElement> {
  const { ort, session: model } = await loadModel();

  // 1. Model input: 320×320 RGB, scaled by the brightest value, then ImageNet-normalized (NCHW).
  const small = document.createElement('canvas');
  small.width = small.height = SIZE;
  const sctx = small.getContext('2d', { willReadFrequently: true })!;
  sctx.drawImage(image, 0, 0, SIZE, SIZE);
  const pixels = sctx.getImageData(0, 0, SIZE, SIZE).data;
  let peak = 1;
  for (let i = 0; i < pixels.length; i += 4) peak = Math.max(peak, pixels[i], pixels[i + 1], pixels[i + 2]);
  const input = new Float32Array(3 * SIZE * SIZE);
  for (let p = 0; p < SIZE * SIZE; p++) {
    for (let c = 0; c < 3; c++) input[c * SIZE * SIZE + p] = (pixels[p * 4 + c] / peak - MEAN[c]) / STD[c];
  }

  // 2. The first output is the saliency map; stretch it to 0–1.
  const results = await model.run({ [model.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
  const saliency = results[model.outputNames[0]].data as Float32Array;
  let lo = Infinity, hi = -Infinity;
  for (const v of saliency) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const span = hi - lo || 1;

  // 3. Use it as the alpha channel of the full-size photo.
  const mask = document.createElement('canvas');
  mask.width = mask.height = SIZE;
  const mctx = mask.getContext('2d')!;
  const maskData = mctx.createImageData(SIZE, SIZE);
  for (let p = 0; p < SIZE * SIZE; p++) maskData.data[p * 4 + 3] = Math.round(((saliency[p] - lo) / span) * 255);
  mctx.putImageData(maskData, 0, 0);

  const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const out = document.createElement('canvas');
  out.width = Math.round(image.naturalWidth * scale);
  out.height = Math.round(image.naturalHeight * scale);
  const octx = out.getContext('2d')!;
  octx.drawImage(image, 0, 0, out.width, out.height);
  octx.globalCompositeOperation = 'destination-in';
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(mask, 0, 0, out.width, out.height);
  return out;
}
