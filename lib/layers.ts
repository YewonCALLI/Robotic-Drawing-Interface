/** Point prompt for SAM, in 0–1 coordinates of the source image. label 1 = include, 0 = exclude. */
export type SamPoint = { x: number; y: number; label: 0 | 1 };

export type Layer = {
  id: string;
  name: string;
  /** Preset id, or '' for no pattern. */
  preset: string;
  rotation: number;
  /** One byte per source pixel (1 = inside). null for the background layer. */
  mask: Uint8Array | null;
  points: SamPoint[];
};

export const BACKGROUND_ID = 'background';

export const createBackground = (): Layer => ({ id: BACKGROUND_ID, name: 'Background', preset: '', rotation: 0, mask: null, points: [] });

export function createLayer(index: number, size: number, preset: string): Layer {
  return { id: crypto.randomUUID(), name: `Object ${index}`, preset, rotation: 0, mask: new Uint8Array(size), points: [] };
}

/**
 * For every source pixel, the index of the layer that owns it.
 * Later layers sit on top; pixels in no object belong to the background (index 0).
 */
export function buildOwnerMap(layers: Layer[], size: number): Int16Array {
  const owner = new Int16Array(size);
  layers.forEach((layer, i) => {
    const m = layer.mask;
    if (!m || m.length !== size) return;
    for (let p = 0; p < size; p++) if (m[p]) owner[p] = i;
  });
  return owner;
}

/** Paints a filled circle into a mask. value 1 adds, 0 erases. Coordinates in source pixels. */
export function paintCircle(mask: Uint8Array, width: number, height: number, cx: number, cy: number, radius: number, value: 0 | 1) {
  const r2 = radius * radius;
  const x0 = Math.max(0, Math.floor(cx - radius));
  const x1 = Math.min(width - 1, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius));
  const y1 = Math.min(height - 1, Math.ceil(cy + radius));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r2) mask[y * width + x] = value;
}

/** Paints a stroke segment as overlapping circles so fast pointer moves leave no gaps. */
export function paintStroke(
  mask: Uint8Array, width: number, height: number,
  from: [number, number], to: [number, number], radius: number, value: 0 | 1,
) {
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (radius / 2)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    paintCircle(mask, width, height, from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, radius, value);
  }
}

/** Tints the selected layer red and other objects grey. Drawn at source resolution. */
export function drawOverlay(target: HTMLCanvasElement, owner: Int16Array, width: number, height: number, selected: number) {
  target.width = width;
  target.height = height;
  const ctx = target.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const d = img.data;
  for (let p = 0; p < owner.length; p++) {
    const o = owner[p];
    const i = p * 4;
    if (o === selected) {
      d[i] = 250; d[i + 1] = 48; d[i + 2] = 48; d[i + 3] = selected === 0 ? 40 : 90;
    } else if (o > 0) {
      d[i + 3] = 28;
    }
  }
  // outline the selected layer so its edge is readable over dense patterns
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (owner[p] !== selected) continue;
      if (owner[p - 1] !== selected || owner[p + 1] !== selected || owner[p - width] !== selected || owner[p + width] !== selected) {
        const i = p * 4;
        d[i] = 250; d[i + 1] = 48; d[i + 2] = 48; d[i + 3] = 255;
      }
    }
  ctx.putImageData(img, 0, 0);
}

/** Bit-packs a mask and base64-encodes it for project files. */
export function packMask(mask: Uint8Array): string {
  const bytes = new Uint8Array(Math.ceil(mask.length / 8));
  for (let i = 0; i < mask.length; i++) if (mask[i]) bytes[i >> 3] |= 1 << (i & 7);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function unpackMask(encoded: string, size: number): Uint8Array {
  const bin = atob(encoded);
  if (bin.length !== Math.ceil(size / 8)) throw new Error('Mask size mismatch');
  const mask = new Uint8Array(size);
  for (let i = 0; i < size; i++) mask[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return mask;
}
