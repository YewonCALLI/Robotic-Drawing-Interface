import { builtin, type Point, type Preset } from './patterns';

export type Cell = { preset: string; rotation: number };

export type ToneSettings = {
  spacing: number;
  weight: number;
  contrast: number;
  threshold: number;
  imageOpacity: number;
};

export type GridSize = { cols: number; rows: number };

export const DEFAULT_TONE: ToneSettings = { spacing: 8, weight: 1.2, contrast: 1, threshold: 220, imageOpacity: 0 };

export const defaultCells = (): Cell[] =>
  Array.from({ length: 12 }, (_, i) => ({
    preset: ['lines', 'waves', 'weave', 'grid'][i % 4],
    rotation: 0,
  }));

/** Builds the offscreen source canvas: the uploaded image, or a built-in still life. */
export function createSourceCanvas(image: HTMLImageElement | null, aspect: number): HTMLCanvasElement {
  const s = document.createElement('canvas');
  s.width = Math.max(1, Math.round(800 * Math.min(1, aspect)));
  s.height = Math.max(1, Math.round(s.width / aspect));
  const ctx = s.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, s.width, s.height);
  if (image) ctx.drawImage(image, 0, 0, s.width, s.height);
  else drawDemoStill(ctx);
  return s;
}

function drawDemoStill(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#e7e3d9';
  ctx.fillRect(0, 0, 800, 800);
  ctx.fillStyle = '#cbc5b8';
  ctx.fillRect(0, 550, 800, 250);
  ctx.fillStyle = '#78776b';
  ctx.beginPath();
  ctx.ellipse(400, 638, 275, 58, -0.1, 0, Math.PI * 2);
  ctx.fill();

  const gr = ctx.createLinearGradient(190, 0, 650, 0);
  gr.addColorStop(0, '#323b32');
  gr.addColorStop(0.45, '#a6ad8b');
  gr.addColorStop(1, '#303b2c');
  ctx.fillStyle = gr;
  ctx.beginPath();
  ctx.moveTo(290, 640);
  ctx.bezierCurveTo(235, 550, 270, 400, 320, 340);
  ctx.lineTo(320, 160);
  ctx.quadraticCurveTo(370, 140, 420, 160);
  ctx.lineTo(420, 340);
  ctx.bezierCurveTo(495, 430, 495, 590, 455, 640);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#33382d';
  ctx.fillRect(315, 150, 110, 30);

  ctx.fillStyle = '#aba182';
  ctx.beginPath();
  ctx.ellipse(560, 570, 120, 85, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#535d43';
  ctx.beginPath();
  ctx.ellipse(555, 535, 14, 45, 0.8, 0, Math.PI * 2);
  ctx.fill();
}

export type Layout =
  | { kind: 'grid'; cells: Cell[]; grid: GridSize }
  | {
      kind: 'layers';
      /** preset + rotation per layer index (0 = background). */
      layers: { preset: string; rotation: number }[];
      /** Layer index per source pixel. */
      owner: Int16Array;
      /** Number of pattern tiles across the canvas width. */
      tiles: number;
    };

type RenderOptions = {
  source: HTMLCanvasElement;
  aspect: number;
  layout: Layout;
  library: Preset[];
  tone: ToneSettings;
  /** Longest edge in px. */
  size?: number;
  /** Show the raw source image instead of the patterned composition. */
  sourceView?: boolean;
};

type Rect = { x: number; y: number; w: number; h: number };

/** Draws the patterned composition. Stroke width follows the source image's darkness. */
export function renderComposition(target: HTMLCanvasElement, opts: RenderOptions) {
  const { source: src, aspect, layout, library, tone, size = 1000, sourceView = false } = opts;
  const w = Math.max(1, Math.round(size * Math.min(1, aspect)));
  const h = Math.max(1, Math.round(w / aspect));
  target.width = w;
  target.height = h;
  const ctx = target.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);

  if (sourceView) {
    ctx.drawImage(src, 0, 0, w, h);
    return;
  }
  if (tone.imageOpacity) {
    ctx.globalAlpha = tone.imageOpacity / 100;
    ctx.drawImage(src, 0, 0, w, h);
    ctx.globalAlpha = 1;
  }

  const data = src.getContext('2d')!.getImageData(0, 0, src.width, src.height).data;
  /** Canvas coordinate → source pixel index. */
  const sourceIndex = (x: number, y: number) => {
    const ix = Math.max(0, Math.min(src.width - 1, Math.floor((x / w) * src.width)));
    const iy = Math.max(0, Math.min(src.height - 1, Math.floor((y / h) * src.height)));
    return iy * src.width + ix;
  };
  const luminance = (p: number) => 0.2126 * data[p * 4] + 0.7152 * data[p * 4 + 1] + 0.0722 * data[p * 4 + 2];
  const pathsFor = (presetId: string) => {
    const preset = library.find((p) => p.id === presetId);
    return preset ? preset.lines || builtin(preset.id, tone.spacing) : null;
  };

  ctx.strokeStyle = '#171a15';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const segment = w / 180; // strokes are split into short segments so width can vary along a line

  /** Draws one 100×100 tile of strokes into rect, keeping only segments where include(sourceIndex) holds. */
  const drawTile = (paths: Point[][], rect: Rect, rotation: number, include?: (p: number) => boolean) => {
    const angle = (rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const toCanvas = (px: number, py: number): [number, number] => {
      const tx = ((px - 50) / 100) * rect.w;
      const ty = ((py - 50) / 100) * rect.h;
      return [rect.x + rect.w / 2 + tx * cos - ty * sin, rect.y + rect.h / 2 + tx * sin + ty * cos];
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    for (const line of paths) {
      for (let j = 1; j < line.length; j++) {
        const [fx, fy] = toCanvas(...line[j - 1]);
        const [tx, ty] = toCanvas(...line[j]);
        const n = Math.max(1, Math.ceil(Math.hypot(tx - fx, ty - fy) / segment));
        for (let k = 0; k < n; k++) {
          const ax = fx + ((tx - fx) * k) / n;
          const ay = fy + ((ty - fy) * k) / n;
          const bx = fx + ((tx - fx) * (k + 1)) / n;
          const by = fy + ((ty - fy) * (k + 1)) / n;
          const p = sourceIndex((ax + bx) / 2, (ay + by) / 2);
          if (include && !include(p)) continue;
          const light = luminance(p);
          if (light > tone.threshold) continue;
          ctx.lineWidth = ((tone.weight * w) / 1000) * (0.4 + Math.pow(1 - light / 255, tone.contrast) * 2.6);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  };

  if (layout.kind === 'grid') {
    const { cols, rows } = layout.grid;
    const cw = w / cols;
    const ch = h / rows;
    layout.cells.forEach((cell, index) => {
      const paths = pathsFor(cell.preset);
      if (!paths) return;
      drawTile(paths, { x: (index % cols) * cw, y: Math.floor(index / cols) * ch, w: cw, h: ch }, cell.rotation);
    });
    return;
  }

  // layers: tile each layer's pattern over the canvas, masked to the pixels that layer owns
  const { owner, layers, tiles } = layout;
  if (owner.length !== src.width * src.height) return;
  const ts = w / tiles;
  const bounds = layerBounds(owner, src.width, src.height, layers.length);
  layers.forEach((layer, li) => {
    const paths = layer.preset ? pathsFor(layer.preset) : null;
    const b = bounds[li];
    if (!paths || !b) return;
    // only visit tiles that overlap this layer's bounding box (source px → canvas px)
    const c0 = Math.floor(((b[0] / src.width) * w) / ts);
    const c1 = Math.floor((((b[2] + 1) / src.width) * w) / ts);
    const r0 = Math.floor(((b[1] / src.height) * h) / ts);
    const r1 = Math.floor((((b[3] + 1) / src.height) * h) / ts);
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) drawTile(paths, { x: c * ts, y: r * ts, w: ts, h: ts }, layer.rotation, (p) => owner[p] === li);
  });
}

/** [minX, minY, maxX, maxY] in source pixels for each layer index, or null when empty. */
function layerBounds(owner: Int16Array, width: number, height: number, count: number) {
  const b: ([number, number, number, number] | null)[] = Array.from({ length: count }, () => null);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const o = owner[y * width + x];
      const r = b[o];
      if (!r) b[o] = [x, y, x, y];
      else {
        if (x < r[0]) r[0] = x;
        if (x > r[2]) r[2] = x;
        if (y < r[1]) r[1] = y;
        if (y > r[3]) r[3] = y;
      }
    }
  return b;
}
