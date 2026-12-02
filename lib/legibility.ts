/**
 * Legibility test sheet: the same samples in several languages (Spanish, Chinese, Korean) at a
 * ladder of font sizes, drawn the same way for every language, so the smallest readable size per
 * language can be found.
 *
 *   1. Each sample is drawn large in the browser with a system font (any script works).
 *   2. The picture is turned into pen lines, one of two ways:
 *        centreline  thin every stroke down to its middle (Zhang–Suen) and trace it: one pen
 *                    line per stroke, like handwriting.
 *        outline     trace the edge of every stroke: two pen lines per stroke, keeps the shape.
 *   3. The lines are scaled to each size (font size = em height, in mm) and laid out in rows:
 *        label   Spanish   Chinese   Korean
 *      Labels use the single-stroke Hershey font.
 *
 * Columns are as wide as each language's sample at the largest size (plus a gap), so samples
 * never overlap. The sheet is laid out in millimetres for a field `fieldWidth` mm wide and sent
 * with its aspect ratio, so on the bottle 1 mm here is 1 mm there, as long as the sheet fits
 * the field (not wider than `fieldWidth`, not taller than the band).
 */
import { HERSHEY_ASCII } from './hershey';
import { toLayers, type Line, type Point } from './lines';
import type { Layer } from './pattern';

/** The languages on the sheet, left to right. Add one here to get another column. */
export const LANGUAGES = [
  { id: 'sp', name: 'Spanish' },
  { id: 'zh', name: 'Chinese' },
  { id: 'ko', name: 'Korean' },
] as const;
export type Language = (typeof LANGUAGES)[number]['id'];

/** Font stacks with Latin, Chinese and Korean faces, so every column uses a matching style. */
export const FONTS = [
  {
    id: 'sans',
    label: 'Sans',
    css: '"Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
  },
  {
    id: 'serif',
    label: 'Serif',
    css: 'Georgia, "Times New Roman", "Songti SC", "STSong", "Noto Serif SC", "AppleMyungjo", "Noto Serif KR", serif',
  },
] as const;
export type FontId = (typeof FONTS)[number]['id'];
export type StrokeMode = 'centreline' | 'outline';

export type LegibilitySettings = {
  /** The sample text per language. */
  texts: Record<Language, string>;
  /** Languages on the sheet; a language that is off gets no column. */
  enabled: Record<Language, boolean>;
  /** Font sizes (em height) in mm, smallest first. */
  sizes: number[];
  font: FontId;
  weight: 400 | 700;
  stroke: StrokeMode;
  labels: boolean;
  /** Width of the field on the bottle, in mm. */
  fieldWidth: number;
};

/** Pixels per em when drawing a sample; enough detail for thinning, small enough to be quick. */
const EM_PX = 96;
const MARGIN = 3; // mm around the sheet
const LABEL_W = 13; // mm for the "6 mm" labels
const LABEL_H = 2.5; // mm, label letter height
const COLUMN_GAP = 3; // mm between language columns

// ── 1. Draw a sample ─────────────────────────────────────────────────

type Bitmap = { w: number; h: number; on: Uint8Array; pad: number };

function rasterize(text: string, font: FontId, weight: number): Bitmap | null {
  if (typeof document === 'undefined' || !text) return null;
  const css = `${weight} ${EM_PX}px ${FONTS.find((f) => f.id === font)?.css ?? 'sans-serif'}`;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const pad = Math.round(EM_PX * 0.25);
  ctx.font = css;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  const h = EM_PX + pad * 2;
  canvas.width = w;
  canvas.height = h;
  ctx.font = css; // resizing resets the font
  ctx.textBaseline = 'top';
  ctx.fillText(text, pad, pad);
  const alpha = ctx.getImageData(0, 0, w, h).data;
  const on = new Uint8Array(w * h);
  for (let i = 0; i < on.length; i++) on[i] = alpha[i * 4 + 3] > 110 ? 1 : 0;
  return { w, h, on, pad };
}

// ── 2a. Centreline ───────────────────────────────────────────────────

/** Zhang–Suen thinning: peel stroke edges until only one-pixel-wide middles are left. */
function thin({ w, h, on: source }: Bitmap): Uint8Array {
  const on = source.slice();
  const at = (x: number, y: number) => on[y * w + x];
  for (let changed = true; changed; ) {
    changed = false;
    for (const step of [0, 1]) {
      const remove: number[] = [];
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          if (!at(x, y)) continue;
          // Neighbours clockwise from north: p2 … p9.
          const p = [at(x, y - 1), at(x + 1, y - 1), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1), at(x - 1, y + 1), at(x - 1, y), at(x - 1, y - 1)];
          const count = p.reduce((a, b) => a + b, 0);
          let rises = 0;
          for (let i = 0; i < 8; i++) if (!p[i] && p[(i + 1) % 8]) rises++;
          const [n, , e, , s, , wv] = p;
          const ok = step === 0 ? !(n && e && s) && !(e && s && wv) : !(n && e && wv) && !(n && s && wv);
          if (count >= 2 && count <= 6 && rises === 1 && ok) remove.push(y * w + x);
        }
      }
      for (const i of remove) on[i] = 0;
      if (remove.length) changed = true;
    }
  }
  return on;
}

/** Trace a one-pixel-wide skeleton into polylines (in pixels), from ends and junctions. */
function traceSkeleton(on: Uint8Array, w: number, h: number): Line[] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && on[y * w + x] === 1;
  // 4-neighbours always link; a diagonal links only if no 4-neighbour already bridges it.
  const neighbours = (i: number): number[] => {
    const x = i % w, y = (i - x) / w;
    const out: number[] = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(x + dx, y + dy)) out.push(i + dy * w + dx);
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      if (at(x + dx, y + dy) && !at(x + dx, y) && !at(x, y + dy)) out.push(i + dy * w + dx);
    }
    return out;
  };
  const seen = new Set<string>();
  const edge = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const point = (i: number): Point => [i % w, Math.floor(i / w)];

  const walk = (from: number, to: number): Line => {
    const line = [point(from), point(to)];
    seen.add(edge(from, to));
    let prev = from, cur = to;
    for (;;) {
      const next = neighbours(cur).filter((n) => n !== prev && !seen.has(edge(cur, n)));
      if (neighbours(cur).length !== 2 || next.length !== 1) break;
      seen.add(edge(cur, next[0]));
      line.push(point(next[0]));
      [prev, cur] = [cur, next[0]];
    }
    return line;
  };

  const lines: Line[] = [];
  const pixels: number[] = [];
  for (let i = 0; i < on.length; i++) if (on[i]) pixels.push(i);
  for (const i of pixels) {
    const n = neighbours(i);
    if (n.length === 0) lines.push([point(i), [i % w + 0.4, Math.floor(i / w)]]); // a dot
    else if (n.length !== 2) for (const j of n) if (!seen.has(edge(i, j))) lines.push(walk(i, j));
  }
  for (const i of pixels) for (const j of neighbours(i)) if (!seen.has(edge(i, j))) lines.push(walk(i, j)); // loops (o, 口)
  return lines;
}

// ── 2b. Outline ──────────────────────────────────────────────────────

/** Trace the edges of the inked pixels into closed loops (in pixels), smoothed through edge midpoints. */
function traceOutline({ w, h, on }: Bitmap): Line[] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && on[y * w + x] === 1;
  // Directed edges with ink on the right, keyed by start corner.
  const edges = new Map<string, Point[]>();
  const add = (x: number, y: number, d: Point) => edges.set(`${x},${y}`, [...(edges.get(`${x},${y}`) ?? []), d]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) add(x, y, [1, 0]);
      if (!at(x + 1, y)) add(x + 1, y, [0, 1]);
      if (!at(x, y + 1)) add(x + 1, y + 1, [-1, 0]);
      if (!at(x - 1, y)) add(x, y + 1, [0, -1]);
    }
  }
  const loops: Line[] = [];
  while (edges.size) {
    const [key, dirs] = edges.entries().next().value!;
    let [x, y] = key.split(',').map(Number);
    let d = dirs[0];
    const corners: Point[] = [];
    for (;;) {
      const k = `${x},${y}`;
      const list = edges.get(k);
      if (!list) break;
      const idx = list.findIndex((o) => o[0] === d[0] && o[1] === d[1]);
      if (idx < 0) break;
      list.splice(idx, 1);
      if (!list.length) edges.delete(k);
      corners.push([x, y]);
      x += d[0];
      y += d[1];
      const options = edges.get(`${x},${y}`) ?? [];
      // Turn right first so pixels touching only at a corner stay apart.
      const right: Point = [-d[1], d[0]], left: Point = [d[1], -d[0]];
      const next = [right, d, left].find((c) => options.some((o) => o[0] === c[0] && o[1] === c[1]));
      if (!next) break;
      d = next;
    }
    if (corners.length < 4) continue;
    const mids = corners.map((p, i): Point => {
      const q = corners[(i + 1) % corners.length];
      return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    });
    loops.push([...mids, mids[0]]);
  }
  return loops;
}

// ── Shared: simplify ─────────────────────────────────────────────────

/** Douglas–Peucker: drop points that stay within `tolerance` of the line through their neighbours. */
function simplify(line: Line, tolerance: number): Line {
  if (line.length < 3) return line;
  const [a, b] = [line[0], line.at(-1)!];
  let worst = 0, index = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [px, py] = line[i];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const d = len ? Math.abs(dy * px - dx * py + b[0] * a[1] - b[1] * a[0]) / len : Math.hypot(px - a[0], py - a[1]);
    if (d > worst) [worst, index] = [d, i];
  }
  if (worst <= tolerance) return [a, b];
  return [...simplify(line.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(line.slice(index), tolerance)];
}

/** A sample as pen lines in em units (1 = font size), with its width in em. Cached per input. */
const cache = new Map<string, { lines: Line[]; width: number }>();
function sampleLines(text: string, font: FontId, weight: number, stroke: StrokeMode) {
  const key = `${text}|${font}|${weight}|${stroke}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const bm = rasterize(text, font, weight);
  if (!bm) return { lines: [], width: 0 };
  const raw = stroke === 'centreline' ? traceSkeleton(thin(bm), bm.w, bm.h) : traceOutline(bm);
  const lines = raw
    .map((l) => simplify(l, stroke === 'centreline' ? 0.9 : 0.6))
    .map((l) => l.map(([x, y]): Point => [(x - bm.pad) / EM_PX, (y - bm.pad) / EM_PX]));
  const result = { lines, width: (bm.w - bm.pad * 2) / EM_PX };
  if (cache.size > 40) cache.clear();
  cache.set(key, result);
  return result;
}

/** Hershey single-stroke text, `height` mm tall, top-left at (x, y) mm. */
function hershey(text: string, x: number, y: number, height: number): Line[] {
  const glyphs = new Map(HERSHEY_ASCII);
  const advance = 0.62 * height;
  return [...text].flatMap((ch, i) =>
    (glyphs.get(ch) ?? []).map((stroke) => stroke.map(([gx, gy]): Point => [x + i * advance + (gx - 0.2) * height, y + gy * height])),
  );
}

// ── 3. The sheet ─────────────────────────────────────────────────────

export type Sheet = {
  layers: Layer[];
  /** Sheet size in mm. */
  width: number;
  height: number;
  /** Width the rows need (mm); more than the field width means the bottle will shrink the sheet. */
  needed: number;
};

/**
 * Lay out the rows in mm and turn them into layers.
 * Colours: palette[0] for the labels, then one per language in LANGUAGES order.
 */
export function legibilitySheet(s: LegibilitySettings, palette: number[]): Sheet {
  const left = MARGIN + (s.labels ? LABEL_W : 0);
  const samples = LANGUAGES.map((l) => sampleLines(s.enabled[l.id] ? s.texts[l.id] : '', s.font, s.weight, s.stroke));

  // Each column starts where the previous one's widest sample (at the largest size) ends.
  const largest = Math.max(...s.sizes, 0);
  const starts: number[] = [];
  let x = left;
  for (const sample of samples) {
    starts.push(x);
    if (sample.width) x += sample.width * largest + COLUMN_GAP;
  }
  const needed = x - COLUMN_GAP + MARGIN;
  const W = Math.max(s.fieldWidth, needed);

  const labels: Line[] = [];
  const columns: Line[][] = LANGUAGES.map(() => []);
  let y = MARGIN;
  for (const size of s.sizes) {
    samples.forEach((sample, i) => {
      columns[i].push(...sample.lines.map((l) => l.map(([u, v]): Point => [starts[i] + u * size, y + v * size])));
    });
    if (s.labels) labels.push(...hershey(`${size}mm`, MARGIN, y + (size - LABEL_H) / 2, LABEL_H));
    y += size * 1.3 + 2;
  }
  const H = y - 2 + MARGIN;

  // mm → field units (height 1, width W / H).
  const toField = (lines: Line[]) => lines.map((l) => l.map(([x, yy]): Point => [x / H, yy / H]));
  const layers = toLayers(
    [
      { marker: palette[0], pieces: toField(labels) },
      ...columns.map((lines, i) => ({ marker: palette[i + 1], pieces: toField(lines) })),
    ],
    W / H,
  );
  return { layers, width: W, height: H, needed };
}

/** Smallest font size (mm) the sheet may use. */
export const MIN_SIZE = 1;
/** Largest font size (mm). */
export const MAX_SIZE = 80;
/** Smallest size (mm) that was readable when drawn on the bottle by the robot (tested Dec 2026). */
export const READABLE_FROM = 43;

/** Parse "3, 4, 5.5" into sizes (MIN_SIZE–MAX_SIZE mm), sorted, without repeats. */
export const parseSizes = (text: string) =>
  [...new Set(text.split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n) && n >= MIN_SIZE && n <= MAX_SIZE))].sort((a, b) => a - b);
