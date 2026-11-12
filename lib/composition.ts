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

/** Receives the composition as short stroke pieces. `segment` ids group pieces of one straight source segment. */
type Pen = {
  piece: (ax: number, ay: number, bx: number, by: number, light: number, segment: number) => void;
  /** Continuity broke (gap, new line or new tile). */
  lift: () => void;
};

const canvasSize = (size: number, aspect: number) => {
  const w = Math.max(1, Math.round(size * Math.min(1, aspect)));
  return { w, h: Math.max(1, Math.round(w / aspect)) };
};

/** Liang–Barsky: clips segment a→b to rect. Returns [t0, t1] along the segment, or null if outside. */
function clipToRect(ax: number, ay: number, bx: number, by: number, r: Rect): [number, number] | null {
  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;
  const edges: [number, number][] = [
    [-dx, ax - r.x], [dx, r.x + r.w - ax],
    [-dy, ay - r.y], [dy, r.y + r.h - ay],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
    else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return [t0, t1];
}

/**
 * Walks the whole composition (grid cells or layers) and hands every visible stroke piece to `pen`.
 * Pieces are clipped to their tile, skipped where the source is brighter than the cutoff,
 * and — in layers mode — skipped outside the layer that owns the pixel.
 */
function traceComposition(w: number, h: number, opts: RenderOptions, pen: Pen) {
  const { source: src, layout, library, tone } = opts;
  const data = src.getContext('2d')!.getImageData(0, 0, src.width, src.height).data;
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
  const step = w / 180; // pieces are short so width and visibility can change along a line
  let segmentId = 0;

  const tile = (paths: Point[][], rect: Rect, rotation: number, include?: (p: number) => boolean) => {
    const angle = (rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const toCanvas = (px: number, py: number): [number, number] => {
      const tx = ((px - 50) / 100) * rect.w;
      const ty = ((py - 50) / 100) * rect.h;
      return [rect.x + rect.w / 2 + tx * cos - ty * sin, rect.y + rect.h / 2 + tx * sin + ty * cos];
    };
    for (const line of paths) {
      pen.lift();
      for (let j = 1; j < line.length; j++) {
        const [px, py] = toCanvas(...line[j - 1]);
        const [qx, qy] = toCanvas(...line[j]);
        const clip = clipToRect(px, py, qx, qy, rect);
        if (!clip) {
          pen.lift();
          continue;
        }
        if (clip[0] > 0) pen.lift();
        const fx = px + (qx - px) * clip[0];
        const fy = py + (qy - py) * clip[0];
        const tx = px + (qx - px) * clip[1];
        const ty = py + (qy - py) * clip[1];
        const n = Math.max(1, Math.ceil(Math.hypot(tx - fx, ty - fy) / step));
        segmentId++;
        for (let k = 0; k < n; k++) {
          const ax = fx + ((tx - fx) * k) / n;
          const ay = fy + ((ty - fy) * k) / n;
          const bx = fx + ((tx - fx) * (k + 1)) / n;
          const by = fy + ((ty - fy) * (k + 1)) / n;
          const p = sourceIndex((ax + bx) / 2, (ay + by) / 2);
          const light = luminance(p);
          if ((include && !include(p)) || light > tone.threshold) {
            pen.lift();
            continue;
          }
          pen.piece(ax, ay, bx, by, light, segmentId);
        }
        if (clip[1] < 1) pen.lift();
      }
    }
    pen.lift();
  };

  if (layout.kind === 'grid') {
    const { cols, rows } = layout.grid;
    const cw = w / cols;
    const ch = h / rows;
    layout.cells.forEach((cell, index) => {
      const paths = pathsFor(cell.preset);
      if (paths) tile(paths, { x: (index % cols) * cw, y: Math.floor(index / cols) * ch, w: cw, h: ch }, cell.rotation);
    });
    return;
  }

  // layers: tile each layer's pattern over the canvas, keeping only the pixels that layer owns
  const { owner, layers, tiles } = layout;
  if (owner.length !== src.width * src.height) return;
  const ts = w / tiles;
  const bounds = layerBounds(owner, src.width, src.height, layers.length);
  layers.forEach((layer, li) => {
    const paths = layer.preset ? pathsFor(layer.preset) : null;
    const b = bounds[li];
    if (!paths || !b) return;
    const c0 = Math.floor(((b[0] / src.width) * w) / ts);
    const c1 = Math.floor((((b[2] + 1) / src.width) * w) / ts);
    const r0 = Math.floor(((b[1] / src.height) * h) / ts);
    const r1 = Math.floor((((b[3] + 1) / src.height) * h) / ts);
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) tile(paths, { x: c * ts, y: r * ts, w: ts, h: ts }, layer.rotation, (p) => owner[p] === li);
  });
}

/** Draws the patterned composition. Stroke width follows the source image's darkness. */
export function renderComposition(target: HTMLCanvasElement, opts: RenderOptions) {
  const { source: src, aspect, tone, size = 1000, sourceView = false } = opts;
  const { w, h } = canvasSize(size, aspect);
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

  ctx.strokeStyle = '#171a15';
  ctx.lineCap = 'round';
  traceComposition(w, h, opts, {
    piece(ax, ay, bx, by, light) {
      ctx.lineWidth = ((tone.weight * w) / 1000) * (0.4 + Math.pow(1 - light / 255, tone.contrast) * 2.6);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    },
    lift() {},
  });
}

/**
 * The same composition as vector paths. Every stroke is 1 unit wide; units are px at `size`.
 * Pieces along one straight segment are merged, so paths keep the original vertices.
 */
export function compositionToSVG(opts: RenderOptions): string {
  const { w, h } = canvasSize(opts.size ?? 2048, opts.aspect);
  const paths: number[][] = [];
  let current: number[] | null = null;
  let lastSegment = -1;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

  traceComposition(w, h, opts, {
    piece(ax, ay, bx, by, _light, segment) {
      if (current && near(current[current.length - 2], ax) && near(current[current.length - 1], ay)) {
        if (segment === lastSegment) {
          current[current.length - 2] = bx; // same straight segment: extend instead of adding a vertex
          current[current.length - 1] = by;
        } else current.push(bx, by);
      } else {
        current = [ax, ay, bx, by];
        paths.push(current);
      }
      lastSegment = segment;
    },
    lift() {
      current = null;
      lastSegment = -1;
    },
  });

  const f = (n: number) => String(Math.round(n * 100) / 100);
  const d = paths.map((p) => {
    let s = `M${f(p[0])} ${f(p[1])}`;
    for (let i = 2; i < p.length; i += 2) s += `L${f(p[i])} ${f(p[i + 1])}`;
    return s;
  });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `<g fill="none" stroke="#000" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">`,
    ...d.map((x) => `<path d="${x}"/>`),
    `</g>`,
    `</svg>`,
  ].join('\n');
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
