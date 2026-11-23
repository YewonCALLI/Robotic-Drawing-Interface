/**
 * Hex tiles: a shape grammar with two rules, and an arm shape.
 *
 *   Vocabulary  a hexagonal cell, and a Y (three arms from the cell's centre).
 *   Rule Y      arms go to corners 0, 2, 4.
 *   Rule Y′     arms go to corners 1, 3, 5 (Y turned 60°).
 *   Arm shape   Bend   how far each arm turns aside (0 = straight, ± = pinwheel).
 *               Curve  off: the arm kinks once halfway. On: it sweeps as one smooth curve.
 *
 * Every corner is shared by three cells, so arms that reach the same corner join into one line.
 * That single connection principle is what turns separate Ys into a network.
 *
 * Cells are flat-topped and laid out in columns; odd columns sit half a cell lower. The field is
 * `aspect` wide and 1 high (so hexagons stay regular) and is scaled to 0–1 at the end.
 */
import { toLayers, type Line, type Point } from './lines';
import type { Layer } from './pattern';

export type Rule = 0 | 1; // 0 = Y, 1 = Y′
export const RULES = [
  { rule: 0 as Rule, name: 'Y', corners: [0, 2, 4] },
  { rule: 1 as Rule, name: 'Y′', corners: [1, 3, 5] },
];

export const LAYOUTS = [
  { id: 'all', label: 'All Y' },
  { id: 'alternate', label: 'Alternate' },
  { id: 'random', label: 'Random' },
] as const;
export type Layout = (typeof LAYOUTS)[number]['id'];

export type Cell = { col: number; row: number; center: Point };

// ── The grid ─────────────────────────────────────────────────────────

/** Cells covering a field `aspect` wide and 1 high, with `columns` cells across. */
export function hexGrid(columns: number, aspect: number): { size: number; cells: Cell[] } {
  const size = aspect / (1.5 * columns); // centre-to-corner distance
  const rowStep = Math.sqrt(3) * size;
  const rows = Math.ceil(1 / rowStep);
  const cells: Cell[] = [];
  for (let col = 0; col <= columns; col++) {
    for (let row = -1; row <= rows; row++) {
      cells.push({ col, row, center: [1.5 * size * col, rowStep * (row + (col % 2) / 2)] });
    }
  }
  return { size, cells };
}

/** Corner k (0–5) of a flat-topped hexagon; 0 is the right point, then clockwise (y points down). */
export function corner([cx, cy]: Point, size: number, k: number): Point {
  const a = (Math.PI / 3) * k;
  return [cx + size * Math.cos(a), cy + size * Math.sin(a)];
}

export type ArmShape = { bend: number; curve: boolean };

const rotate = ([x, y]: Point, a: number): Point => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const unit = ([x, y]: Point): Point => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};

/** One arm between corner k and the centre: kinked once halfway (curve off) or a smooth curve (on). */
export function arm(center: Point, size: number, k: number, shape: ArmShape): Line {
  const end = corner(center, size, k);
  const { bend, curve } = shape;

  if (!curve) {
    const [dx, dy] = [center[0] - end[0], center[1] - end[1]];
    const mid: Point = [end[0] + dx / 2 + (dy * bend) / 2, end[1] + dy / 2 - (dx * bend) / 2];
    return bend ? [end, mid, center] : [end, center];
  }

  // A cubic curve leaving the corner turned by −φ and arriving turned by +φ: a C-shaped sweep.
  const phi = bend * (Math.PI / 2);
  const length = Math.hypot(center[0] - end[0], center[1] - end[1]);
  const along = unit([center[0] - end[0], center[1] - end[1]]);
  const t0 = rotate(along, -phi), t1 = rotate(along, phi);
  const p1: Point = [end[0] + (t0[0] * length) / 3, end[1] + (t0[1] * length) / 3];
  const p2: Point = [center[0] - (t1[0] * length) / 3, center[1] - (t1[1] * length) / 3];
  return Array.from({ length: 21 }, (_, i): Point => {
    const t = i / 20, u = 1 - t;
    return [
      u ** 3 * end[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * center[0],
      u ** 3 * end[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * center[1],
    ];
  });
}

/** Which rule a cell starts with, before any clicks. */
export function baseRule(layout: Layout, col: number, row: number, seed: number): Rule {
  if (layout === 'all') return 0;
  if (layout === 'alternate') return (row & 1) as Rule;
  // Random, but the same for the same seed: a small integer hash of (col, row, seed).
  let h = (col * 374761393 + row * 668265263 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 1) as Rule;
}

/** The cell whose centre is nearest to (x, y) in field units. */
export function cellAt(cells: Cell[], x: number, y: number): Cell | undefined {
  let best: Cell | undefined, bestDistance = Infinity;
  for (const cell of cells) {
    const d = (cell.center[0] - x) ** 2 + (cell.center[1] - y) ** 2;
    if (d < bestDistance) [best, bestDistance] = [cell, d];
  }
  return best;
}

// ── Putting it together ──────────────────────────────────────────────

/** Every cell's Y or Y′, joined, clipped to the field. Y lines use `palette[0]`, Y′ lines `palette[1]`. */
export function tileLayers(
  cells: Cell[],
  size: number,
  ruleOf: (cell: Cell) => Rule,
  shape: ArmShape,
  palette: [number, number],
  aspect: number,
): Layer[] {
  const arms: [Line[], Line[]] = [[], []];
  for (const cell of cells) {
    const rule = ruleOf(cell);
    for (const k of RULES[rule].corners) arms[rule].push(arm(cell.center, size, k, shape));
  }

  return toLayers(arms.map((pieces, rule) => ({ marker: palette[rule], pieces })), aspect);
}
