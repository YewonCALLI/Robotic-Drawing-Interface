/**
 * Woven cloth for a pen plotter.
 *
 * The draft is a small grid that repeats: `cells[row][col]` is true where the warp (vertical
 * thread) lies on top of the weft (horizontal thread). Each warp column and weft row also has a
 * colour slot (A, B, C…), and each slot is drawn with one marker. Changing only the colour order
 * turns the same structure into stripes, houndstooth, pinwheels… ("colour-and-weave").
 *
 * How the cloth is drawn:
 *   1. Find the visible pieces of every thread (where the other thread is not on top).
 *   2. Draw each piece as its two long edges plus diagonal hatching inside.
 *   3. Scale everything to the 0–1 field Rhino expects.
 *
 * Steps 1–2 use "thread units": one unit is the spacing between two threads, the same length
 * across and down, so the hatching stays at 45°.
 */
import type { Layer } from './pattern';

export type Cells = boolean[][];

export type Draft = {
  cells: Cells;
  /** Colour slot of each warp column (length = columns). */
  warpColors: number[];
  /** Colour slot of each weft row (length = rows). */
  weftColors: number[];
};

/** Names of the colour slots, in order. */
export const SLOTS = ['A', 'B', 'C'];

export type WeaveSettings = {
  /** How many times the draft repeats across and down. */
  repeatX: number;
  repeatY: number;
  /** Thread width as a share of the thread spacing (0.7 = 70% thread, 30% gap). */
  width: number;
  /** Hatch lines across one thread. 0 = outline only. */
  hatch: number;
};

type Point = [number, number];
type Line = Point[];
type Rect = { x0: number; y0: number; x1: number; y1: number };

// ── Editing the draft ────────────────────────────────────────────────

function makeCells(cols: number, rows: number, warpOnTop: (col: number, row: number) => boolean): Cells {
  return Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_, col) => warpOnTop(col, row)));
}

/** The draft a new Weave tab starts with: plain weave, 4×4, warp all A, weft all B. */
export const START: Draft = {
  cells: makeCells(4, 4, (col, row) => (col + row) % 2 === 0),
  warpColors: [0, 0, 0, 0],
  weftColors: [1, 1, 1, 1],
};

/** Change the draft size, keeping what still fits. New threads copy the colour of the last one. */
export function resize(draft: Draft, cols: number, rows: number): Draft {
  const fit = (colors: number[], length: number) => Array.from({ length }, (_, i) => colors[i] ?? colors.at(-1) ?? 0);
  return {
    cells: makeCells(cols, rows, (col, row) => draft.cells[row]?.[col] ?? false),
    warpColors: fit(draft.warpColors, cols),
    weftColors: fit(draft.weftColors, rows),
  };
}

/** Swap which thread is on top at one crossing. */
export function toggle(draft: Draft, col: number, row: number): Draft {
  const { cells } = draft;
  return { ...draft, cells: makeCells(cells[0].length, cells.length, (c, r) => (c === col && r === row ? !cells[r][c] : cells[r][c])) };
}

/** Give one warp column or weft row the next colour slot (A → B → C → A). */
export function cycleColor(draft: Draft, thread: 'warp' | 'weft', index: number): Draft {
  const key = thread === 'warp' ? 'warpColors' : 'weftColors';
  return { ...draft, [key]: draft[key].map((slot, i) => (i === index ? (slot + 1) % SLOTS.length : slot)) };
}

// ── Step 1: visible pieces ───────────────────────────────────────────

/**
 * Where a thread can be seen between `start` and `end`, given the bands where the other thread
 * covers it. Bands come in order and never overlap.
 */
function between(start: number, end: number, covered: [number, number][]): [number, number][] {
  const pieces: [number, number][] = [];
  let from = start;
  for (const [a, b] of covered) {
    if (a > from) pieces.push([from, a]);
    from = b;
  }
  if (from < end) pieces.push([from, end]);
  return pieces;
}

// ── Step 2: outline + hatching ───────────────────────────────────────

/**
 * 45° lines filling a rectangle, `gap` apart. ╲ for warp, ╱ for weft, so the two read apart.
 * Lines shorter than `minLength` (the little stubs that land in the corners) are left out.
 */
function hatch(r: Rect, gap: number, direction: '╲' | '╱', minLength: number): Line[] {
  const step = gap * Math.SQRT2; // 45° lines `gap` apart are √2·gap apart along x
  const longEnough = (from: number, to: number) => (to - from) * Math.SQRT2 >= minLength;
  const lines: Line[] = [];
  if (direction === '╲') {
    // lines y = x − c
    for (let k = Math.ceil((r.x0 - r.y1) / step); k * step <= r.x1 - r.y0; k++) {
      const c = k * step;
      const from = Math.max(r.x0, r.y0 + c), to = Math.min(r.x1, r.y1 + c);
      if (longEnough(from, to)) lines.push([[from, from - c], [to, to - c]]);
    }
  } else {
    // lines y = c − x
    for (let k = Math.ceil((r.x0 + r.y0) / step); k * step <= r.x1 + r.y1; k++) {
      const c = k * step;
      const from = Math.max(r.x0, c - r.y1), to = Math.min(r.x1, c - r.y0);
      if (longEnough(from, to)) lines.push([[from, c - from], [to, c - to]]);
    }
  }
  return lines;
}

// ── Putting it together ──────────────────────────────────────────────

/**
 * The whole cloth, one layer per marker. `palette[slot]` is the marker for colour slot A, B, C….
 */
export function weaveLayers(draft: Draft, settings: WeaveSettings, palette: number[]): Layer[] {
  const { cells, warpColors, weftColors } = draft;
  const rows = cells.length;
  const cols = cells[0]?.length ?? 0;
  if (!rows || !cols) return [];

  const ends = cols * settings.repeatX; // number of warp threads
  const picks = rows * settings.repeatY; // number of weft threads
  const half = settings.width / 2; // half a thread's width
  const gap = settings.hatch > 0 ? settings.width / settings.hatch : 0;
  const minHatch = settings.width / 2; // drop hatch stubs shorter than half a thread width
  const warpOnTop = (end: number, pick: number) => cells[pick % rows][end % cols];

  // Thread n is centred at n + 0.5 and covers [n + 0.5 − half, n + 0.5 + half].
  const band = (n: number): [number, number] => [n + 0.5 - half, n + 0.5 + half];

  // The cloth fills the whole field, so threads run right up to its edges.
  const top = 0, bottom = picks;
  const left = 0, right = ends;

  // Lines collected per marker. Several slots may share a marker; they end up in one layer.
  const byMarker = new Map<number, Line[]>();
  const linesFor = (marker: number) => {
    if (!byMarker.has(marker)) byMarker.set(marker, []);
    return byMarker.get(marker)!;
  };

  for (let end = 0; end < ends; end++) {
    const warp = linesFor(palette[warpColors[end % cols]]);
    const [x0, x1] = band(end);
    const covered = Array.from({ length: picks }, (_, pick) => pick).filter((pick) => !warpOnTop(end, pick)).map(band);
    for (const [y0, y1] of between(top, bottom, covered)) {
      warp.push([[x0, y0], [x0, y1]], [[x1, y0], [x1, y1]]);
      if (gap) warp.push(...hatch({ x0, y0, x1, y1 }, gap, '╲', minHatch));
    }
  }

  for (let pick = 0; pick < picks; pick++) {
    const weft = linesFor(palette[weftColors[pick % rows]]);
    const [y0, y1] = band(pick);
    const covered = Array.from({ length: ends }, (_, end) => end).filter((end) => warpOnTop(end, pick)).map(band);
    for (const [x0, x1] of between(left, right, covered)) {
      weft.push([[x0, y0], [x1, y0]], [[x0, y1], [x1, y1]]);
      if (gap) weft.push(...hatch({ x0, y0, x1, y1 }, gap, '╱', minHatch));
    }
  }

  // Step 3: thread units → 0–1 field.
  const toField = (lines: Line[]) => lines.map((line) => line.map(([x, y]): Point => [x / ends, y / picks]));

  return [...byMarker]
    .filter(([, lines]) => lines.length)
    .sort(([a], [b]) => a - b) // MARKERS order, like the other modes
    .map(([marker, lines]) => ({ marker, strokes: toField(lines) }));
}

/** Total points across all layers, to check against the bridge's limit. */
export const countPoints = (layers: Layer[]) =>
  layers.reduce((sum, layer) => sum + layer.strokes.reduce((n, stroke) => n + stroke.length, 0), 0);
