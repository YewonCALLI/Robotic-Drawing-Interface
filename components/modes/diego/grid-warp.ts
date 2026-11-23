/**
 * Grid pattern (no photo), like a type grid tool: a grid whose columns and rows each get their
 * own width / height (a wave plus random variation). By default the cells are filled with the
 * letters of a text, one per cell, each stretched to fill its cell, so letters get tall and thin
 * or short and wide as the wave passes. Cells can hold a shape instead. Output strokes are in
 * 0–1 over the pattern.
 */
import type { Pt } from './hatch';
import { LINE_GLYPHS } from './lineal';

/** Single-stroke letters, each scaled to fill its own 0–1 box (so it stretches to the whole cell). */
const LETTERS = new Map<string, Pt[][]>(
  [...LINE_GLYPHS].filter(([, strokes]) => strokes.length).map(([ch, strokes]) => {
    const pts = strokes.flat();
    const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
    const y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
    const sx = x1 - x0 || 1, sy = y1 - y0 || 1;
    // Thin glyphs (I, 1, !) stay thin and centred instead of being stretched into a bar.
    const fx = x1 - x0 < 0.05 ? () => 0.5 : (x: number) => (x - x0) / sx;
    const fy = y1 - y0 < 0.05 ? () => 0.5 : (y: number) => (y - y0) / sy;
    return [ch, strokes.map((st) => st.map(([x, y]): Pt => [fx(x), fy(y)]))];
  }),
);

export type Shape = 'letters' | 'none' | 'horizontal' | 'vertical' | 'cross' | 'diagonal' | 'zigzag' | 'circle' | 'diamond';
export const SHAPES: { id: Shape; label: string }[] = [
  { id: 'letters', label: 'Letters' },
  { id: 'horizontal', label: 'Lines ─' },
  { id: 'vertical', label: 'Lines │' },
  { id: 'cross', label: 'Cross ┼' },
  { id: 'diagonal', label: 'Diagonal ╱' },
  { id: 'zigzag', label: 'Zigzag' },
  { id: 'circle', label: 'Circle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'none', label: 'Grid only' },
];

export type GridSettings = {
  columns: number;
  rows: number;
  /** How much column widths swing (0 = all equal, 1 = from almost nothing to double). */
  waveX: number;
  /** How much row heights swing. */
  waveY: number;
  /** Number of wave cycles across / down. */
  freqX: number;
  freqY: number;
  /** Slides the waves (0–1 = one full cycle). */
  phase: number;
  /** Random extra width/height per column/row (0–1). */
  variation: number;
  seed: number;
  shape: Shape;
  /** Lines (or rings) inside each cell. */
  density: number;
  /** Each cell picks a random shape instead of all using `shape`. */
  mix: boolean;
  /** Draw the cell borders. */
  showGrid: boolean;
  /** Empty margin inside each cell, 0–0.4 of its size. */
  margin: number;
  /** Letters mode: the text that fills the grid, one character per cell, repeating. */
  text: string;
  /** Letters mode: how many times each letter is traced, slightly offset (bolder with a pen). */
  weight: number;
};

export const DEFAULT_GRID: GridSettings = {
  columns: 8,
  rows: 8,
  waveX: 0.7,
  waveY: 0.8,
  freqX: 1,
  freqY: 1.5,
  phase: 0,
  variation: 0.15,
  seed: 0,
  shape: 'letters',
  density: 5,
  mix: false,
  showGrid: false,
  margin: 0.08,
  text: 'TYPE GRID ',
  weight: 1,
};

/** Random 0–1, fixed for a given (seed, index). */
function noise(seed: number, i: number) {
  let x = Math.imul(seed + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 0x632be5ab, 0xc2b2ae35);
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d);
  x ^= x >>> 12;
  return (x >>> 0) / 4294967296;
}

/** Cumulative borders (0…1) of `n` bands whose sizes follow a wave plus noise. */
export function bandEdges(n: number, wave: number, freq: number, phase: number, variation: number, seed: number) {
  const sizes = Array.from({ length: n }, (_, i) => {
    const w = Math.sin(2 * Math.PI * ((freq * (i + 0.5)) / n + phase));
    const r = (noise(seed, i) - 0.5) * 2;
    return Math.max(0.04, 1 + wave * 0.96 * w + variation * r);
  });
  const total = sizes.reduce((a, b) => a + b, 0);
  const edges = [0];
  for (const s of sizes) edges.push(edges[edges.length - 1] + s / total);
  edges[n] = 1;
  return edges;
}

/** `shape` drawn in the unit cell (0–1 × 0–1), as strokes. */
function unitShape(shape: Shape, n: number): Pt[][] {
  const t = (i: number) => (i + 0.5) / n; // evenly spaced inside, away from the borders
  switch (shape) {
    case 'horizontal':
      return Array.from({ length: n }, (_, i) => [[0, t(i)], [1, t(i)]]);
    case 'vertical':
      return Array.from({ length: n }, (_, i) => [[t(i), 0], [t(i), 1]]);
    case 'cross':
      return [...unitShape('horizontal', n), ...unitShape('vertical', n)];
    case 'diagonal': {
      // n lines at 45° across the cell, clipped to it.
      const out: Pt[][] = [];
      for (let i = 0; i < n; i++) {
        const c = ((i + 0.5) / n) * 2; // x + y = c, from 0 to 2
        const a: Pt = c <= 1 ? [0, c] : [c - 1, 1];
        const b: Pt = c <= 1 ? [c, 0] : [1, c - 1];
        out.push([a, b]);
      }
      return out;
    }
    case 'zigzag':
      return Array.from({ length: n }, (_, i) => {
        const y0 = i / n, y1 = (i + 1) / n;
        return [[0, y0], [0.25, y1], [0.5, y0], [0.75, y1], [1, y0]] as Pt[];
      });
    case 'circle':
      return Array.from({ length: n }, (_, i) => {
        const r = (0.5 * (i + 1)) / n;
        return Array.from({ length: 33 }, (_, k): Pt => {
          const a = (k / 32) * Math.PI * 2;
          return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)];
        });
      });
    case 'diamond':
      return Array.from({ length: n }, (_, i) => {
        const r = (0.5 * (i + 1)) / n;
        return [[0.5, 0.5 - r], [0.5 + r, 0.5], [0.5, 0.5 + r], [0.5 - r, 0.5], [0.5, 0.5 - r]] as Pt[];
      });
    default:
      return [];
  }
}

const MIXABLE = SHAPES.map((s) => s.id).filter((s) => s !== 'none' && s !== 'letters');

export function gridPattern(s: GridSettings) {
  const ex = bandEdges(s.columns, s.waveX, s.freqX, s.phase, s.variation, s.seed);
  const ey = bandEdges(s.rows, s.waveY, s.freqY, s.phase, s.variation, s.seed + 7919);
  const strokes: Pt[][] = [];
  const cache = new Map<Shape, Pt[][]>();
  const shapeOf = (sh: Shape) => {
    let v = cache.get(sh);
    if (!v) cache.set(sh, (v = unitShape(sh, Math.max(1, Math.round(s.density)))));
    return v;
  };

  const text = [...(s.text || ' ')];
  // Bold: trace each letter again, nudged by a tiny fixed amount (same thickness in every cell).
  const nudge = 0.0025;
  const offsets: Pt[] = Array.from({ length: Math.max(1, Math.round(s.weight)) }, (_, k) =>
    k === 0 ? [0, 0] : [nudge * Math.cos(k * 2.4) * Math.ceil(k / 3), nudge * Math.sin(k * 2.4) * Math.ceil(k / 3)]);

  for (let r = 0; r < s.rows; r++) {
    for (let c = 0; c < s.columns; c++) {
      const w = ex[c + 1] - ex[c], h = ey[r + 1] - ey[r];
      const mx = w * s.margin, my = h * s.margin;
      const x0 = ex[c] + mx, y0 = ey[r] + my, cw = w - 2 * mx, ch = h - 2 * my;
      if (cw <= 0 || ch <= 0) continue;
      const place = ([x, y]: Pt, [ox, oy]: Pt = [0, 0]): Pt => [
        Math.min(1, Math.max(0, x0 + x * cw + ox)),
        Math.min(1, Math.max(0, y0 + y * ch + oy)),
      ];
      if (s.shape === 'letters' && !s.mix) {
        // Letters flow left to right, top to bottom, repeating the text.
        const glyph = LETTERS.get(text[(r * s.columns + c) % text.length]) ?? [];
        for (const o of offsets) for (const st of glyph) strokes.push(st.map((p) => place(p, o)));
        continue;
      }
      const sh = s.mix ? MIXABLE[Math.floor(noise(s.seed + 31, r * 1000 + c) * MIXABLE.length)] : s.shape;
      for (const st of shapeOf(sh)) strokes.push(st.map((p) => place(p)));
    }
  }
  if (s.showGrid) {
    for (const x of ex) strokes.push([[x, 0], [x, 1]]);
    for (const y of ey) strokes.push([[0, y], [1, y]]);
  }
  return { strokes, points: strokes.reduce((n, st) => n + st.length, 0) };
}
