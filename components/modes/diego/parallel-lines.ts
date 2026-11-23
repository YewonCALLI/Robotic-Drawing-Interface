/**
 * Parallel filter: one set of parallel lines across the whole photo, all at the same angle.
 * The photo is split into tones (see toneMap in ./hatch.ts); darker regions draw more of the
 * lines, lighter regions skip some, so tone comes only from how many lines repeat.
 *
 * Each tone gets its own exact spacing, spread evenly from Gap min (darkest) to Gap max
 * (lightest drawn tone). All lines share one angle and one origin, so they line up across regions.
 */
import { minStroke, toneMap, toneOutlines, type Pt, type ToneSettings } from './hatch';

export type ParallelSettings = ToneSettings & {
  /** Line spacing of the darkest tone, in thousandths of the photo width. */
  minGap: number;
  /** Line spacing of the lightest drawn tone, in thousandths of the photo width. */
  maxGap: number;
  /** Line angle in degrees (0 = horizontal). */
  angle: number;
  outlines: boolean;
  blankLight: boolean;
};

export const DEFAULT_PARALLEL: ParallelSettings = {
  detail: 200,
  tones: 5,
  smooth: 2,
  minArea: 2,
  invert: false,
  minGap: 8,
  maxGap: 40,
  angle: 0,
  outlines: false,
  colors: true,
  blankLight: true,
};

export type ParallelResult = { strokes: Pt[][]; lines: number; points: number };

export function parallel(image: HTMLImageElement | HTMLCanvasElement, s: ParallelSettings): ParallelResult {
  const { w, h, K, level } = toneMap(image, s);
  const drawn = s.blankLight ? K - 1 : K; // tones 0..drawn-1 get lines
  const pxPerUnit = w / 1000;

  /** Exact spacing (pixels) of tone t, linear from minGap to maxGap. */
  const gapOf = (t: number) => {
    const k = drawn > 1 ? t / (drawn - 1) : 0;
    return Math.max(0.75, (s.minGap + (s.maxGap - s.minGap) * k) * pxPerUnit);
  };

  const a = (s.angle * Math.PI) / 180;
  const dx = Math.cos(a), dy = Math.sin(a);
  const nx = -dy, ny = dx;
  let smin = Infinity, smax = -Infinity, tmin = Infinity, tmax = -Infinity;
  for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
    const sv = x * nx + y * ny, tv = x * dx + y * dy;
    smin = Math.min(smin, sv); smax = Math.max(smax, sv);
    tmin = Math.min(tmin, tv); tmax = Math.max(tmax, tv);
  }

  const strokes: Pt[][] = [];
  const step = 0.5;
  const at = (sv: number, tv: number): Pt => [(sv * nx + tv * dx) / w, (sv * ny + tv * dy) / h];
  let lines = 0;

  // One pass per tone: that tone's lines, drawn only where the photo has that tone.
  for (let tone = 0; tone < drawn; tone++) {
    const gap = gapOf(tone);
    const minLen = minStroke(w, gap);
    for (let sv = Math.ceil(smin / gap) * gap; sv <= smax; sv += gap) {
      let start = NaN; // NaN = not inside a run (t can be negative)
      let any = false;
      for (let t = tmin; t <= tmax + step; t += step) {
        let on = false;
        if (t <= tmax) {
          const x = Math.floor(sv * nx + t * dx), y = Math.floor(sv * ny + t * dy);
          on = x >= 0 && y >= 0 && x < w && y < h && level[y * w + x] === tone;
        }
        if (on && Number.isNaN(start)) start = t;
        if (!on && !Number.isNaN(start)) {
          const end = t - step;
          if (end - start >= minLen) {
            strokes.push([at(sv, start), at(sv, end)]);
            any = true;
          }
          start = NaN;
        }
      }
      if (any) lines++;
    }
  }

  if (s.outlines) strokes.push(...toneOutlines(level, w, h, K));
  const points = strokes.reduce((n, st) => n + st.length, 0);
  return { strokes, lines, points };
}
