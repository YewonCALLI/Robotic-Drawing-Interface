/**
 * Line-only characters for the text modes (Grid, Type 3D). Tiny dots (the dot of i / j, ! ? : ;
 * and the full stop) don't draw well with a marker, so they are removed from every glyph, and the
 * random buttons only pick characters made purely of lines.
 */
import { HERSHEY_ASCII } from '@/lib/hershey';
import type { Pt } from './hatch';

/** A stroke smaller than this (in the 0–1 em box) is a dot, not a line. */
const DOT = 0.1;

export function isDot(stroke: [number, number][]) {
  const xs = stroke.map((p) => p[0]), ys = stroke.map((p) => p[1]);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < DOT;
}

/** Every Hershey glyph with its dots removed (an "i" becomes a plain stroke). */
export const LINE_GLYPHS = new Map<string, Pt[][]>(
  HERSHEY_ASCII.map(([ch, strokes]) => [ch, strokes.filter((st) => !isDot(st)) as Pt[][]]),
);

/** Letters made only of lines (no i / j). */
export const LINE_LOWER = 'abcdefghklmnopqrstuvwxyz';
export const LINE_UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Symbols made only of lines: no dots and no tiny marks like , ' ` ". */
export const LINE_SYMBOLS = '#$%&()*+-/<=>@[\\]^_{|}~';

/** `length` random characters from `pool` (6–12 when not given). */
export function randomFrom(pool: string, length = 6 + Math.floor(Math.random() * 7)) {
  let out = '';
  for (let i = 0; i < length; i++) out += pool[Math.floor(Math.random() * pool.length)];
  return out;
}
