/// <reference lib="webworker" />
// SlimSAM (Segment Anything) running in the browser via transformers.js.
// encode: analyse one image (slow, once per image). decode: points → mask (fast, per click).
import { AutoProcessor, RawImage, SamModel, Tensor, env } from '@huggingface/transformers';

const MODEL_ID = 'Xenova/slimsam-77-uniform';
env.allowLocalModels = false;

type Point = { x: number; y: number; label: 0 | 1 };
export type SamRequest =
  | { type: 'encode'; id: number; width: number; height: number; pixels: Uint8ClampedArray }
  | { type: 'decode'; id: number; points: Point[] };
export type SamResponse =
  | { type: 'progress'; progress: number }
  | { type: 'encoded'; id: number }
  | { type: 'mask'; id: number; mask: Uint8Array; width: number; height: number }
  | { type: 'error'; id: number; error: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (msg: SamResponse, transfer: Transferable[] = []) => ctx.postMessage(msg, transfer);

let loading: Promise<[SamModel, Awaited<ReturnType<typeof AutoProcessor.from_pretrained>>]> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let inputs: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let embeddings: any = null;

function load() {
  if (!loading) {
    const files = new Map<string, { loaded: number; total: number }>();
    loading = Promise.all([
      SamModel.from_pretrained(MODEL_ID, {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        progress_callback: (p: any) => {
          if (p.status !== 'progress' || !p.total) return;
          files.set(p.file, { loaded: p.loaded, total: p.total });
          let loaded = 0;
          let total = 0;
          files.forEach((f) => ((loaded += f.loaded), (total += f.total)));
          post({ type: 'progress', progress: Math.round((loaded / total) * 100) });
        },
      }) as Promise<SamModel>,
      AutoProcessor.from_pretrained(MODEL_ID),
    ]);
    loading.catch(() => (loading = null));
  }
  return loading;
}

ctx.onmessage = async ({ data }: MessageEvent<SamRequest>) => {
  try {
    const [model, processor] = await load();

    if (data.type === 'encode') {
      const image = new RawImage(data.pixels, data.width, data.height, 4).rgb();
      inputs = await processor(image);
      embeddings = await model.get_image_embeddings(inputs);
      post({ type: 'encoded', id: data.id });
      return;
    }

    if (!inputs || !embeddings) throw new Error('No image has been analysed yet.');
    const [rh, rw] = inputs.reshaped_input_sizes[0];
    const coords = data.points.flatMap((p) => [p.x * rw, p.y * rh]);
    const input_points = new Tensor('float32', Float32Array.from(coords), [1, 1, data.points.length, 2]);
    const input_labels = new Tensor('int64', BigInt64Array.from(data.points.map((p) => BigInt(p.label))), [1, 1, data.points.length]);
    const out = await model({ ...embeddings, input_points, input_labels });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const masks: any[] = await (processor as any).post_process_masks(out.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes);
    const tensor = masks[0]; // [1, 3, H, W] — three candidate masks
    const [, , height, width] = tensor.dims as number[];
    const scores = out.iou_scores.data as Float32Array;
    let best = 0;
    for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
    const plane = width * height;
    const mask = new Uint8Array(tensor.data.subarray(best * plane, (best + 1) * plane));
    post({ type: 'mask', id: data.id, mask, width, height }, [mask.buffer]);
  } catch (e) {
    post({ type: 'error', id: data.id, error: e instanceof Error ? e.message : String(e) });
  }
};
