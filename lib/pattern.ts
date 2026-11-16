/** A point in tile space. 0–1 is one tile; after a swap step, values can reach 1.5. */
export type Point = { x: number; y: number };
/** One pen stroke, drawn with one of the MARKERS (index). */
export type Stroke = { marker: number; points: Point[] };
/** 0 = draw, 1 = swap left/right, 2 = swap top/bottom too. */
export type Step = 0 | 1 | 2;

/** Values sent to Rhino (the sliders were removed, so these are fixed). */
export const COLUMNS = 3;
export const ROWS = 2;
export const CENTER = 0.44;

/**
 * The studio's markers. The index is the marker's id everywhere: in the payload, in bridge.py
 * (MARKERS there must match this order) and as the Grasshopper branch {index}.
 * `outline` makes light inks visible on the white canvas.
 */
export const MARKERS: { name: string; color: string; outline?: string }[] = [
  { name: 'White', color: '#ffffff', outline: '#8a8a8a' },
  { name: 'Gold', color: '#c9a227' },
  { name: 'Silver', color: '#a8a9ad', outline: '#6f7075' },
  { name: 'Bronze', color: '#a0642c' },
  { name: 'Red', color: '#e03131' },
  { name: 'Blue', color: '#1c64d6' },
  { name: 'Green', color: '#2b9348' },
  { name: 'Black', color: '#000000' },
];
export const DEFAULT_MARKER = 7;

const GUIDE = '#d1d1d1';
const GUIDE_STRONG = '#fa3030';

/** `short` is shown on small screens so the toolbar stays compact. */
export const STEPS: { step: Step; label: string; short: string; instruction: string }[] = [
  { step: 0, label: '1. Draw', short: '1 Draw', instruction: 'Draw in the middle of the cross guides.' },
  { step: 1, label: '2. Swap left/right', short: '2 Swap ↔', instruction: 'The left and right pieces are swapped. Fill the gaps along the vertical seam.' },
  { step: 2, label: '3. Swap top/bottom', short: '3 Swap ↕', instruction: 'The top and bottom pieces are swapped too. Draw across the seams where they cross in the middle.' },
];

export const phaseOf = (step: Step) => ({ x: step >= 1 ? 0.5 : 0, y: step === 2 ? 0.5 : 0 });

function tracePath(ctx: CanvasRenderingContext2D, points: Point[], x: (p: Point) => number, y: (p: Point) => number, thickness: number) {
  ctx.beginPath();
  if (points.length === 1) {
    ctx.arc(x(points[0]), y(points[0]), thickness / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    points.forEach((p, i) => (i ? ctx.lineTo(x(p), y(p)) : ctx.moveTo(x(p), y(p))));
    ctx.stroke();
  }
}

/** Draw every stroke repeated across a columns × rows grid, each in its marker's colour (or `override`). */
export function drawRepeats(
  ctx: CanvasRenderingContext2D,
  strokes: Stroke[],
  width: number,
  height: number,
  columns: number,
  rows: number,
  step: Step,
  thickness: number,
  override?: string,
) {
  const { x: phaseX, y: phaseY } = phaseOf(step);
  const tileWidth = width / columns;
  const tileHeight = height / rows;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const { marker, points } of strokes) {
    if (!points.length) continue;
    const ink = MARKERS[marker] ?? MARKERS[DEFAULT_MARKER];
    const outline = override ? undefined : ink.outline;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const gx = thickness / tileWidth, gy = thickness / tileHeight;
    for (let row = Math.ceil(phaseY - maxY - gy); row <= Math.floor(rows + phaseY - minY + gy); row++) {
      for (let col = Math.ceil(phaseX - maxX - gx); col <= Math.floor(columns + phaseX - minX + gx); col++) {
        const x = (p: Point) => (p.x + col - phaseX) * tileWidth;
        const y = (p: Point) => (p.y + row - phaseY) * tileHeight;
        if (outline) {
          ctx.strokeStyle = ctx.fillStyle = outline;
          ctx.lineWidth = thickness + 2;
          tracePath(ctx, points, x, y, thickness + 2);
        }
        ctx.strokeStyle = ctx.fillStyle = override ?? ink.color;
        ctx.lineWidth = thickness;
        tracePath(ctx, points, x, y, thickness);
      }
    }
  }
}

export function drawGuide(ctx: CanvasRenderingContext2D, x: number, y: number, endX: number, endY: number, strong: boolean) {
  ctx.strokeStyle = strong ? GUIDE_STRONG : GUIDE;
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(endX, endY);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Example: a five-petal flower with a dot in the middle, in the given marker. */
export function sampleFlower(marker: number): Stroke[] {
  const flower = Array.from({ length: 181 }, (_, i) => {
    const t = (i / 180) * Math.PI * 2;
    const r = 0.5 + 0.46 * Math.cos(5 * t);
    return { x: 0.5 + 0.27 * r * Math.cos(t), y: 0.5 + 0.32 * r * Math.sin(t) };
  });
  return [
    { marker, points: flower },
    { marker, points: [{ x: 0.5, y: 0.5 }] },
  ];
}

type Vec = [number, number];
const inside = (p: Vec) => p.every((v) => v >= 0 && v <= 1);

function clipSegment(a: Vec, b: Vec): [Vec, Vec] | null {
  let start = 0, end = 1;
  for (let axis = 0; axis < 2; axis++) {
    const d = b[axis] - a[axis];
    if (!d) {
      if (a[axis] < 0 || a[axis] > 1) return null;
      continue;
    }
    const t0 = -a[axis] / d, t1 = (1 - a[axis]) / d;
    start = Math.max(start, Math.min(t0, t1));
    end = Math.min(end, Math.max(t0, t1));
  }
  if (start > end) return null;
  const at = (t: number) => a.map((v, i) => Math.min(1, Math.max(0, v + t * (b[i] - v)))) as Vec;
  return [at(start), at(end)];
}

/** Repeat one stroke COLUMNS × ROWS times and clip it to a normalized 0–1 field. */
function repeatStroke(stroke: Point[], step: Step, columns: number, rows: number, output: Vec[][]) {
  const { x: px, y: py } = phaseOf(step);
  const minX = Math.min(...stroke.map((p) => p.x)), maxX = Math.max(...stroke.map((p) => p.x));
  const minY = Math.min(...stroke.map((p) => p.y)), maxY = Math.max(...stroke.map((p) => p.y));
  for (let row = Math.ceil(py - maxY); row <= Math.floor(rows + py - minY); row++) {
    for (let col = Math.ceil(px - maxX); col <= Math.floor(columns + px - minX); col++) {
      const positions = stroke.map((p) => [(p.x + col - px) / columns, (p.y + row - py) / rows] as Vec);
      let run: Vec[] = [];
      positions.forEach((point, i) => {
        if (i) {
          const clipped = clipSegment(positions[i - 1], point);
          if (clipped) {
            if (!run.length) run.push(clipped[0]);
            run.push(clipped[1]);
          }
        } else if (positions.length === 1 && inside(point)) {
          run.push(point);
        }
        if (run.length && (!inside(point) || i === positions.length - 1)) {
          output.push(run);
          run = [];
        }
      });
    }
  }
}

export type Layer = { marker: number; strokes: Vec[][] };

/** One layer per marker that has strokes, in MARKERS order — what gets sent to Rhino. */
export function finalLayers(strokes: Stroke[], step: Step, columns = COLUMNS, rows = ROWS): Layer[] {
  return MARKERS.flatMap((_, marker) => {
    const output: Vec[][] = [];
    for (const stroke of strokes) {
      if (stroke.marker === marker && stroke.points.length) repeatStroke(stroke.points, step, columns, rows, output);
    }
    return output.length ? [{ marker, strokes: output }] : [];
  });
}

/* PNG export (disabled)
export function exportPNG(strokes: Stroke[], step: Step, onDone: (message: string) => void) {
  const png = document.createElement('canvas');
  png.width = 2048;
  png.height = Math.round((2048 * ROWS) / COLUMNS);
  const ctx = png.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, png.width, png.height);
  drawRepeats(ctx, strokes, png.width, png.height, COLUMNS, ROWS, step, 10);
  png.toBlob((blob) => {
    if (!blob) return onDone('Could not save the PNG. Please try again.');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bottle-pattern.png';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    onDone('PNG saved.');
  });
}
*/
