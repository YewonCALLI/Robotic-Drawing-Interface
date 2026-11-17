/**
 * Single-line glyphs for the photo modes. A robot pen can only draw lines, so every glyph is a
 * set of polylines in a 0–1 box (y down). A single-point stroke is a dot.
 * Each set is sorted by ink (total line length), lightest first, so a darker photo cell gets a
 * glyph with more lines.
 */
import { HERSHEY_ASCII } from './hershey';

type P = [number, number];
type GlyphStrokes = P[][];
export type Glyph = { char: string; strokes: GlyphStrokes; ink: number };

const h = (y: number, x0 = 0.15, x1 = 0.85): P[] => [[x0, y], [x1, y]];
const v = (x: number, y0 = 0.15, y1 = 0.85): P[] => [[x, y0], [x, y1]];
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];

function inkOf(strokes: GlyphStrokes) {
  let total = 0;
  for (const s of strokes) {
    if (s.length === 1) total += 0.12; // a dot still leaves some ink
    for (let i = 1; i < s.length; i++) total += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
  }
  return total;
}

function build(entries: [string, GlyphStrokes][]): Glyph[] {
  return entries.map(([char, strokes]) => ({ char, strokes, ink: inkOf(strokes) })).sort((a, b) => a.ink - b.ink);
}

/**
 * Every printable ASCII character (94 + space) from the Hershey single-stroke font. With this many
 * characters a cell takes the one whose ink is closest to its darkness (see `glyphFor`).
 */
export const ASCII_SET = build([[' ', []], ...HERSHEY_ASCII]);

/** Square, CJK-style glyphs whose density grows with the number of strokes. */
export const GLYPH_SET = build([
  ['　', []],
  ['一', [h(0.5, 0.1, 0.9)]],
  ['二', [h(0.3, 0.22, 0.78), h(0.72, 0.1, 0.9)]],
  ['三', [h(0.2, 0.22, 0.78), h(0.5, 0.26, 0.74), h(0.8, 0.1, 0.9)]],
  ['川', [v(0.2, 0.12, 0.88), v(0.5, 0.18, 0.82), v(0.8, 0.1, 0.9)]],
  ['口', [rect(0.18, 0.18, 0.82, 0.82)]],
  ['日', [rect(0.22, 0.1, 0.78, 0.9), h(0.5, 0.22, 0.78)]],
  ['月', [[[0.22, 0.92], [0.26, 0.1], [0.8, 0.1], [0.8, 0.92]], h(0.38, 0.26, 0.8), h(0.64, 0.25, 0.8)]],
  ['田', [rect(0.15, 0.15, 0.85, 0.85), h(0.5), v(0.5)]],
  ['目', [rect(0.24, 0.08, 0.76, 0.92), h(0.36, 0.24, 0.76), h(0.64, 0.24, 0.76)]],
  ['冊', [rect(0.12, 0.2, 0.88, 0.88), v(0.38, 0.1, 0.88), v(0.62, 0.1, 0.88), h(0.55, 0.04, 0.96)]],
  ['囲', [rect(0.1, 0.1, 0.9, 0.9), h(0.37, 0.1, 0.9), h(0.63, 0.1, 0.9), v(0.37, 0.1, 0.9), v(0.63, 0.1, 0.9)]],
  ['回', [rect(0.1, 0.1, 0.9, 0.9), rect(0.32, 0.32, 0.68, 0.68), h(0.5, 0.1, 0.32), h(0.5, 0.68, 0.9), v(0.5, 0.1, 0.32), v(0.5, 0.68, 0.9)]],
]);

function ellipse(cx: number, cy: number, rx: number, ry: number, steps = 16): P[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = (Math.PI * 2 * i) / steps;
    return [cx + rx * Math.sin(t), cy - ry * Math.cos(t)] as P;
  });
}

/** Digits for the ASCII "Outline" style: 0 sits on the outline, 7 marks dark areas, 1 mid-tones. */
export const DIGITS: Record<'0' | '1' | '7', Glyph> = {
  '0': { char: '0', strokes: [ellipse(0.5, 0.5, 0.26, 0.38)], ink: 0 },
  '1': { char: '1', strokes: [[[0.34, 0.3], [0.52, 0.14], [0.52, 0.86]], h(0.86, 0.32, 0.72)], ink: 0 },
  '7': { char: '7', strokes: [[[0.24, 0.14], [0.76, 0.14], [0.42, 0.86]]], ink: 0 },
};

export type PhotoMode = 'ascii' | 'glyph';
/**
 * `ink`: pick the glyph whose ink best matches the darkness (smooth tone with a large set).
 * `rank`: spread darkness evenly over the glyphs (small hand-made sets, every glyph gets used).
 */
export type GlyphSet = { glyphs: Glyph[]; match: 'ink' | 'rank' };
export const GLYPH_SETS: Record<PhotoMode, GlyphSet> = {
  ascii: { glyphs: ASCII_SET, match: 'ink' },
  glyph: { glyphs: GLYPH_SET, match: 'rank' },
};

/** Pick the glyph for a darkness value in 0–1. Glyphs are sorted by ink, lightest first. */
export function glyphFor({ glyphs, match }: GlyphSet, darkness: number): Glyph {
  const d = Math.min(1, Math.max(0, darkness));
  if (match === 'rank') return glyphs[Math.round(d * (glyphs.length - 1))];
  const target = d * glyphs[glyphs.length - 1].ink;
  let lo = 0, hi = glyphs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (glyphs[mid].ink < target) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && target - glyphs[lo - 1].ink < glyphs[lo].ink - target ? glyphs[lo - 1] : glyphs[lo];
}
