/**
 * Small line tools shared by the shape-grammar modes (Tile, L-system). They work in a field
 * `width` wide and 1 high, so angles and circles stay true, and scale to 0–1 at the end.
 */
import type { Layer } from './pattern';

export type Point = [number, number];
export type Line = Point[];

/**
 * Join pieces that meet end to end into longer lines, so the pen lifts less. Walks from loose
 * ends first, then around whatever loops are left.
 */
export function joinLines(pieces: Line[]): Line[] {
  const key = ([x, y]: Point) => `${x.toFixed(5)},${y.toFixed(5)}`;
  const at = new Map<string, number[]>(); // point → pieces touching it
  pieces.forEach((piece, i) => {
    for (const p of [piece[0], piece.at(-1)!]) at.set(key(p), [...(at.get(key(p)) ?? []), i]);
  });
  const used = new Array(pieces.length).fill(false);
  const free = (k: string) => (at.get(k) ?? []).filter((i) => !used[i]);

  const starts = [...at.keys()].sort((a, b) => (at.get(b)!.length % 2) - (at.get(a)!.length % 2));
  const lines: Line[] = [];
  for (const start of starts) {
    while (free(start).length) {
      let here = start;
      const line: Line = [];
      for (let next = free(here)[0]; next !== undefined; next = free(here)[0]) {
        used[next] = true;
        const piece = key(pieces[next][0]) === here ? pieces[next] : [...pieces[next]].reverse();
        line.push(...(line.length ? piece.slice(1) : piece));
        here = key(piece.at(-1)!);
      }
      lines.push(line);
    }
  }
  return lines;
}

/** Keep the parts of a polyline inside [0, width] × [0, 1]. */
export function clipToField(line: Line, width: number): Line[] {
  const out: Line[] = [];
  let run: Line = [];
  for (let i = 1; i < line.length; i++) {
    const seg = clipSegment(line[i - 1], line[i], width);
    if (!seg) {
      if (run.length) out.push(run);
      run = [];
      continue;
    }
    if (!run.length) run.push(seg[0]);
    run.push(seg[1]);
    if (seg[1] !== line[i]) {
      out.push(run); // the segment left the field
      run = [];
    }
  }
  if (run.length) out.push(run);
  return out.filter((l) => l.length > 1);
}

function clipSegment(a: Point, b: Point, width: number): [Point, Point] | null {
  let t0 = 0, t1 = 1;
  const d: Point = [b[0] - a[0], b[1] - a[1]];
  for (const [p, dp, hi] of [[a[0], d[0], width], [a[1], d[1], 1]]) {
    if (Math.abs(dp) < 1e-12) {
      if (p < 0 || p > hi) return null;
      continue;
    }
    const u = -p / dp, v = (hi - p) / dp;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  if (t1 - t0 < 1e-9) return null;
  const point = (t: number): Point => [a[0] + t * d[0], a[1] + t * d[1]];
  return [t0 === 0 ? a : point(t0), t1 === 1 ? b : point(t1)];
}

/**
 * Pieces per marker → layers: each marker's pieces are joined, clipped to the field and scaled
 * to 0–1. Parts sharing a marker become one layer. Layers come in MARKERS order.
 */
export function toLayers(parts: { marker: number; pieces: Line[] }[], width: number): Layer[] {
  const byMarker = new Map<number, Line[]>();
  for (const { marker, pieces } of parts) byMarker.set(marker, [...(byMarker.get(marker) ?? []), ...pieces]);
  return [...byMarker]
    .map(([marker, pieces]) => ({ marker, lines: joinLines(pieces).flatMap((line) => clipToField(line, width)) }))
    .filter(({ lines }) => lines.length)
    .sort((a, b) => a.marker - b.marker)
    .map(({ marker, lines }) => ({ marker, strokes: lines.map((line) => line.map(([x, y]): Point => [x / width, y])) }));
}
