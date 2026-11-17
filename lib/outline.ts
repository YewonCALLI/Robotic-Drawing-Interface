/**
 * ASCII "Outline" style:
 *   1. trace the boundary between light and dark (an iso-line at darkness 0.5) with marching squares,
 *   2. put a `0` on that outline every OUTLINE_SPACING cells,
 *   3. in the remaining cells scatter `7` (dark) and `1` (mid-tone) with ordered dithering, so darker
 *      areas get more digits but never a solid block; light cells stay empty.
 * Everything is single-line polylines in the normalized 0–1 field.
 */
import { DIGITS, type Glyph } from './glyphs';
import { toneMap, type Grid, type PhotoSettings } from './photo';

type P = [number, number];

/** Distance between the 0s along an outline, in cells. */
const OUTLINE_SPACING = 2;
/** Outlines shorter than this (in cells) are noise and dropped. */
const MIN_OUTLINE = 1.5;
/** Simplification tolerance for outlines, in fine-grid samples. */
const SIMPLIFY = 0.35;
export const DARK = 0.68;
export const MID = 0.42;
const DIGIT_MARGIN = 0.14;
/** Share of cells that get a digit in the darkest areas. */
const MAX_DENSITY = 0.6;
/** 4×4 ordered-dither thresholds (0–1). */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((row) => row.map((v) => (v + 0.5) / 16));

/** Marching squares over the fine grid; returns outline polylines in field coordinates. */
function traceOutlines(grid: Grid, settings: PhotoSettings): P[][] {
  const { cols, rows } = grid;
  const tone = toneMap(grid, settings);
  const d = (i: number, j: number) => tone[j * cols + i] - 0.5;
  const at = (i: number, j: number): P => [(i + 0.5) / cols, (j + 0.5) / rows];
  // Point on the edge between two samples; ordered so both neighbouring squares compute the same value.
  const edge = (i0: number, j0: number, i1: number, j1: number): P => {
    if (i1 < i0 || j1 < j0) [i0, j0, i1, j1] = [i1, j1, i0, j0];
    const a = d(i0, j0), b = d(i1, j1);
    const t = a === b ? 0.5 : a / (a - b);
    const [x0, y0] = at(i0, j0), [x1, y1] = at(i1, j1);
    return [x0 + t * (x1 - x0), y0 + t * (y1 - y0)];
  };
  const segments: [P, P][] = [];
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const tl = d(i, j) > 0, tr = d(i + 1, j) > 0, br = d(i + 1, j + 1) > 0, bl = d(i, j + 1) > 0;
      const code = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const top = () => edge(i, j, i + 1, j);
      const right = () => edge(i + 1, j, i + 1, j + 1);
      const bottom = () => edge(i, j + 1, i + 1, j + 1);
      const left = () => edge(i, j, i, j + 1);
      const centre = d(i, j) + d(i + 1, j) + d(i + 1, j + 1) + d(i, j + 1) > 0;
      switch (code) {
        case 1: case 14: segments.push([left(), bottom()]); break;
        case 2: case 13: segments.push([bottom(), right()]); break;
        case 3: case 12: segments.push([left(), right()]); break;
        case 4: case 11: segments.push([top(), right()]); break;
        case 6: case 9: segments.push([top(), bottom()]); break;
        case 7: case 8: segments.push([left(), top()]); break;
        case 5: // saddle: tr and bl dark
          if (centre) segments.push([left(), top()], [bottom(), right()]);
          else segments.push([left(), bottom()], [top(), right()]);
          break;
        case 10: // saddle: tl and br dark
          if (centre) segments.push([top(), right()], [left(), bottom()]);
          else segments.push([left(), top()], [bottom(), right()]);
          break;
      }
    }
  }
  return joinSegments(segments);
}

function joinSegments(segments: [P, P][]): P[][] {
  const key = (p: P) => `${Math.round(p[0] * 1e7)},${Math.round(p[1] * 1e7)}`;
  const byPoint = new Map<string, number[]>();
  segments.forEach((s, index) => {
    for (const p of s) {
      const k = key(p);
      const list = byPoint.get(k);
      if (list) list.push(index);
      else byPoint.set(k, [index]);
    }
  });
  const used = new Uint8Array(segments.length);
  const next = (p: P) => {
    for (const index of byPoint.get(key(p)) ?? []) {
      if (used[index]) continue;
      used[index] = 1;
      const [a, b] = segments[index];
      return key(a) === key(p) ? b : a;
    }
    return null;
  };
  const lines: P[][] = [];
  segments.forEach(([a, b], index) => {
    if (used[index]) return;
    used[index] = 1;
    const line: P[] = [a, b];
    for (let p = next(line[line.length - 1]); p; p = next(line[line.length - 1])) line.push(p);
    for (let p = next(line[0]); p; p = next(line[0])) line.unshift(p);
    lines.push(line);
  });
  return lines;
}

/** Ramer–Douglas–Peucker in a space scaled by (sx, sy). */
function simplify(points: P[], tolerance: number, sx: number, sy: number): P[] {
  if (points.length < 3) return points;
  const dist = (p: P, a: P, b: P) => {
    const ax = a[0] * sx, ay = a[1] * sy, bx = b[0] * sx, by = b[1] * sy, px = p[0] * sx, py = p[1] * sy;
    const dx = bx - ax, dy = by - ay;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  let worst = 0, index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const value = dist(points[i], points[0], points[points.length - 1]);
    if (value > worst) [worst, index] = [value, i];
  }
  if (worst <= tolerance) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, index + 1), tolerance, sx, sy).slice(0, -1), ...simplify(points.slice(index), tolerance, sx, sy)];
}

/** Length of a polyline measured in coarse cells. */
const cellLength = (a: P, b: P, cols: number, rows: number) => Math.hypot((b[0] - a[0]) * cols, (b[1] - a[1]) * rows);

function placeGlyph(glyph: Glyph, cx: number, cy: number, cols: number, rows: number): P[][] {
  const span = 1 - 2 * DIGIT_MARGIN;
  return glyph.strokes.map((s) => s.map(([gx, gy]) => [(cx - 0.5 + DIGIT_MARGIN + gx * span) / cols, (cy - 0.5 + DIGIT_MARGIN + gy * span) / rows] as P));
}

export type OutlineResult = { strokes: P[][]; digits: number };

/**
 * @param fine   luminance grid used for the outline (several samples per cell)
 * @param coarse luminance grid with one sample per character cell
 */
export function outlinePattern(fine: Grid, coarse: Grid, settings: PhotoSettings): OutlineResult {
  const { cols, rows } = coarse;
  const tone = toneMap(coarse, settings);
  const outlines = traceOutlines(fine, settings)
    .map((line) => simplify(line, SIMPLIFY, fine.cols, fine.rows))
    .filter((line) => line.slice(1).reduce((sum, p, i) => sum + cellLength(line[i], p, cols, rows), 0) >= MIN_OUTLINE);

  const strokes: P[][] = [...outlines];
  const blocked = new Uint8Array(cols * rows); // cells an outline passes through, or that hold a 0
  const block = (x: number, y: number) => {
    const c = Math.floor(x * cols), r = Math.floor(y * rows);
    if (c >= 0 && c < cols && r >= 0 && r < rows) blocked[r * cols + c] = 1;
  };
  let digits = 0;

  // 0s along each outline, every OUTLINE_SPACING cells (starting half a step in).
  for (const line of outlines) {
    let travelled = 0, nextMark = OUTLINE_SPACING / 2;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const length = cellLength(a, b, cols, rows);
      const steps = Math.max(1, Math.ceil(length * 2));
      for (let s = 1; s <= steps; s++) block(a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps);
      while (travelled + length >= nextMark) {
        const t = length ? (nextMark - travelled) / length : 0;
        const x = a[0] + t * (b[0] - a[0]), y = a[1] + t * (b[1] - a[1]);
        strokes.push(...placeGlyph(DIGITS['0'], x * cols, y * rows, cols, rows));
        block(x, y);
        digits++;
        nextMark += OUTLINE_SPACING;
      }
      travelled += length;
    }
  }

  // In cells the outline doesn't touch: scatter digits with ordered dithering, so darker areas get
  // more of them (never a solid block). 7 marks dark cells, 1 mid-tones; light cells stay empty.
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (blocked[r * cols + c]) continue;
      const value = tone[r * cols + c];
      if (value < MID) continue;
      const density = MAX_DENSITY * Math.min(1, (value - MID) / (1 - MID) + 0.15);
      if (density <= BAYER[r % 4][c % 4]) continue;
      const glyph = value >= DARK ? DIGITS['7'] : DIGITS['1'];
      strokes.push(...placeGlyph(glyph, c + 0.5, r + 0.5, cols, rows));
      digits++;
    }
  }
  return { strokes, digits };
}
