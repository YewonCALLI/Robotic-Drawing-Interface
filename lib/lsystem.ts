/**
 * L-system bands for a pen plotter.
 *
 *   Axiom      a short string of symbols A and B: the first row.
 *   Rules      A → …, B → … : every generation rewrites each symbol with its rule.
 *   Geometry   each symbol's cell is split evenly among the symbols it rewrites into, so every
 *              row nests inside the one before. Generation 0 is the bottom row; each next
 *              generation is the row above (or below, growing down).
 *   Drawing    a pen can't fill, so a symbol's cells are filled with vertical hatching on one
 *              shared lattice: where a symbol carries on from row to row, its hatch lines join
 *              into one long line. Optional outlines trace where A meets B.
 *
 * The field is square (1 × 1); see lib/lines.ts for joining and scaling.
 */
import { toLayers, type Line } from './lines';
import type { Layer } from './pattern';

export type Letter = 'A' | 'B';
export const SYMBOLS: Letter[] = ['A', 'B'];
export type Rules = Record<Letter, string>;

export const PRESETS: { id: string; label: string; axiom: string; rules: Rules }[] = [
  { id: 'comb', label: 'Comb', axiom: 'AB', rules: { A: 'AB', B: 'AB' } },
  { id: 'thue', label: 'Thue–Morse', axiom: 'AB', rules: { A: 'AB', B: 'BA' } },
  { id: 'cantor', label: 'Cantor', axiom: 'A', rules: { A: 'ABA', B: 'BBB' } },
  { id: 'fibonacci', label: 'Fibonacci', axiom: 'A', rules: { A: 'AB', B: 'A' } },
];

/** Keep only A and B, at most `max` of them (upper-cased). */
export const clean = (text: string, max: number) => text.toUpperCase().replace(/[^AB]/g, '').slice(0, max);

/** Every generation's string, from the axiom on. Stops early if a row would get too long. */
export function derive(axiom: string, rules: Rules, generations: number, maxLength = 2048): string[] {
  const rows = [axiom];
  while (rows.length < generations) {
    const next = [...rows.at(-1)!].map((s) => rules[s as Letter] || s).join('');
    if (!next || next.length > maxLength) break;
    rows.push(next);
  }
  return rows;
}

export type Cell = { symbol: Letter; x0: number; x1: number };

/** Each row's cells across 0–1; a cell's children share its width evenly. */
export function cells(axiom: string, rules: Rules, generations: number): Cell[][] {
  const rows = derive(axiom, rules, generations);
  const out: Cell[][] = [];
  const split = (x0: number, x1: number, text: string): Cell[] =>
    [...text].map((symbol, i) => ({ symbol: symbol as Letter, x0: x0 + ((x1 - x0) * i) / text.length, x1: x0 + ((x1 - x0) * (i + 1)) / text.length }));
  rows.forEach((_, g) => {
    if (g === 0) out.push(split(0, 1, axiom));
    else out.push(out[g - 1].flatMap((c) => split(c.x0, c.x1, rules[c.symbol] || c.symbol)));
  });
  return out;
}

export type LSettings = {
  generations: number;
  /** Hatch spacing as a share of the field width. */
  gap: number;
  hatch: Record<Letter, boolean>;
  outline: boolean;
  /** Generation 0 at the bottom (true) or the top. */
  growUp: boolean;
};

/** Hatch lines, per symbol, and outlines where A meets B. Colours: A, B, Edge = palette[0..2]. */
export function lsystemLayers(axiom: string, rules: Rules, s: LSettings, palette: [number, number, number]): Layer[] {
  const rows = cells(axiom, rules, s.generations);
  const h = 1 / rows.length;
  const rowTop = (g: number) => (s.growUp ? 1 - (g + 1) * h : g * h);

  // Hatching: vertical lines at x = (k + ½)·gap, cut to each cell of a hatched symbol.
  const hatch: Record<Letter, Line[]> = { A: [], B: [] };
  rows.forEach((row, g) => {
    const y0 = rowTop(g), y1 = y0 + h;
    for (const c of row) {
      if (!s.hatch[c.symbol]) continue;
      for (let k = Math.ceil(c.x0 / s.gap - 0.5); (k + 0.5) * s.gap < c.x1; k++) {
        const x = (k + 0.5) * s.gap;
        if (x >= c.x0) hatch[c.symbol].push([[x, y0], [x, y1]]);
      }
    }
  });

  // Outlines: inside a row between cells of different symbols, and between rows where the
  // symbol above differs from the one below.
  const edges: Line[] = [];
  if (s.outline) {
    rows.forEach((row, g) => {
      const y0 = rowTop(g), y1 = y0 + h;
      for (let i = 1; i < row.length; i++) if (row[i].symbol !== row[i - 1].symbol) edges.push([[row[i].x0, y0], [row[i].x0, y1]]);
      if (g === 0) return;
      const below = rows[g - 1];
      const y = s.growUp ? y1 : y0; // the edge shared with the previous generation
      const cuts = [...new Set([...row, ...below].flatMap((c) => [c.x0, c.x1]))].sort((a, b) => a - b);
      const symbolAt = (list: Cell[], x: number) => list.find((c) => c.x0 <= x && x < c.x1)?.symbol;
      for (let i = 1; i < cuts.length; i++) {
        const mid = (cuts[i - 1] + cuts[i]) / 2;
        if (symbolAt(row, mid) !== symbolAt(below, mid)) edges.push([[cuts[i - 1], y], [cuts[i], y]]);
      }
    });
  }

  return toLayers(
    [
      { marker: palette[0], pieces: hatch.A },
      { marker: palette[1], pieces: hatch.B },
      { marker: palette[2], pieces: edges },
    ],
    1,
  );
}
