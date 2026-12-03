/**
 * Maze Text: a labyrinth of wavy lines (a Turing / reaction–diffusion pattern) that is finer
 * on the text, so the words show up as denser bundles of lines.
 *
 *   1. The text becomes a mask, and every cell gets its signed distance to the letters' outline.
 *      From that distance comes a density (1 = finest stripes): inside the letters (Fill), in a
 *      band along the outline (Outline) or both.
 *   2. A field `u` starts as stripes running parallel to the outline (so the lines hug the
 *      letters), fading into random noise away from the text.
 *   3. Each step, every cell compares a small blur of `u` (activator) with a wider blur
 *      (inhibitor) and moves towards whichever wins. That grows stripes whose width is set by the
 *      blur size. Blurs are computed at a ladder of sizes and every cell uses the size that
 *      matches its density, so stripes are narrow on the text and wide around it.
 *   4. The pen lines are the borders between the stripes (the iso-line u = 0), traced with
 *      marching squares, smoothed and simplified. Output strokes are in 0–1 over the field.
 */
import type { Pt } from './hatch';

export type MazeStyle = 'fill' | 'outline' | 'both';
export const MAZE_STYLES: { id: MazeStyle; label: string }[] = [
  { id: 'fill', label: 'Fill (dense inside the letters)' },
  { id: 'outline', label: 'Outline (dense along the edges)' },
  { id: 'both', label: 'Fill + outline' },
];

export type MazeMethod = 'line' | 'maze';
export const MAZE_METHODS: { id: MazeMethod; label: string }[] = [
  { id: 'line', label: 'One continuous line' },
  { id: 'maze', label: 'Separate lines (maze)' },
];

export type MazeSettings = {
  /** One line that grows until it fills the field (./maze-grow.ts), or a maze of separate lines. */
  method: MazeMethod;
  style: MazeStyle;
  /** About how many lines a horizontal cut across the field crosses, away from the text. */
  lines: number;
  /** How much finer the stripes get on the text (1 = same, 3 = three times finer). */
  contrast: number;
  /** How much the lines follow the letters' outlines (0 = random maze, 1 = they hug the letters). */
  align: number;
  /** Fill: how gradual the change from coarse to fine is at the outline. */
  soften: number;
  /** Outline: how far the dense band reaches from the outline, in coarse stripe widths. */
  band: number;
  /** Maze: simulation steps (more = smoother, more settled lines). */
  steps: number;
  /** One line: how smooth and straight the line stays (higher = longer, calmer curves). */
  smooth: number;
  /** Changes the random start. */
  seed: number;
  /** Maze: lines shorter than this (in % of the field width) are dropped. */
  minLength: number;
};

export const DEFAULT_MAZE: MazeSettings = {
  method: 'line',
  style: 'fill',
  lines: 60,
  contrast: 3.5,
  align: 0.8,
  soften: 0.5,
  band: 1,
  steps: 30,
  smooth: 0.3,
  seed: 1,
  minLength: 0.5,
};

/** A text mask: 1 inside the letters, 0 outside, `cols × rows`, row by row. */
export type Mask = { cols: number; rows: number; data: Float32Array };

/** Most cells the simulation uses (keeps it under about a second). */
const MAX_CELLS = 280_000;

/** Grid size for the simulation: about 5 cells per fine line spacing, within MAX_CELLS. */
export function gridSize(s: MazeSettings, aspect: number) {
  const want = Math.max(2, s.lines) * Math.max(1, s.contrast) * 5;
  const cols = Math.round(Math.max(120, Math.min(want, Math.sqrt(MAX_CELLS * aspect))));
  return { cols, rows: Math.max(16, Math.round(cols / aspect)) };
}

/** Small seeded PRNG (mulberry32). */
export function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box blur along rows, as a running sum. A fractional radius mixes floor(r) and floor(r) + 1. Edges repeat. */
function blurRows(src: Float32Array, dst: Float32Array, cols: number, rows: number, r: number) {
  const r0 = Math.floor(r), f = r - r0;
  const n0 = 2 * r0 + 1, w0 = (1 - f) / n0, w1 = f / (n0 + 2);
  const last = cols - 1;
  for (let y = 0; y < rows; y++) {
    const o = y * cols;
    let sum = 0;
    for (let j = -r0; j <= r0; j++) sum += src[o + (j < 0 ? 0 : j > last ? last : j)];
    for (let x = 0; x < cols; x++) {
      const lo = x - r0 - 1, hi = x + r0 + 1, out = x - r0;
      const vHi = src[o + (hi > last ? last : hi)];
      dst[o + x] = sum * w0 + (sum + src[o + (lo < 0 ? 0 : lo)] + vHi) * w1;
      sum += vHi - src[o + (out < 0 ? 0 : out)];
    }
  }
}

/** The same down the columns, a whole row at a time (keeps memory access in order). */
function blurCols(src: Float32Array, dst: Float32Array, cols: number, rows: number, r: number, sums: Float64Array) {
  const r0 = Math.floor(r), f = r - r0;
  const n0 = 2 * r0 + 1, w0 = (1 - f) / n0, w1 = f / (n0 + 2);
  const last = rows - 1;
  sums.fill(0);
  for (let j = -r0; j <= r0; j++) {
    const o = (j < 0 ? 0 : j > last ? last : j) * cols;
    for (let x = 0; x < cols; x++) sums[x] += src[o + x];
  }
  for (let y = 0; y < rows; y++) {
    const lo = y - r0 - 1, hi = y + r0 + 1, out = y - r0;
    const oLo = (lo < 0 ? 0 : lo) * cols, oHi = (hi > last ? last : hi) * cols, oOut = (out < 0 ? 0 : out) * cols;
    const o = y * cols;
    for (let x = 0; x < cols; x++) {
      const sum = sums[x], vHi = src[oHi + x];
      dst[o + x] = sum * w0 + (sum + src[oLo + x] + vHi) * w1;
      sums[x] = sum + vHi - src[oOut + x];
    }
  }
}

/** Separable blur, two box passes per axis (close to a Gaussian). `tmp` and `sums` are scratch space. */
function blur(src: Float32Array, out: Float32Array, cols: number, rows: number, r: number, tmp: Float32Array, sums: Float64Array) {
  blurRows(src, tmp, cols, rows, r);
  blurCols(tmp, out, cols, rows, r, sums);
  blurRows(out, tmp, cols, rows, r);
  blurCols(tmp, out, cols, rows, r, sums);
  return out;
}

/** 1D squared distance transform (Felzenszwalb & Huttenlocher). */
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}

/** Distance (in cells) from every cell to the nearest cell where `on` is set. */
function distanceTo(on: Uint8Array, cols: number, rows: number) {
  const BIG = 1e12;
  const m = Math.max(cols, rows);
  const f = new Float64Array(m), d = new Float64Array(m), z = new Float64Array(m + 1), v = new Int32Array(m);
  const grid = new Float64Array(cols * rows);
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) f[y] = on[y * cols + x] ? 0 : BIG;
    edt1d(f, rows, d, v, z);
    for (let y = 0; y < rows; y++) grid[y * cols + x] = d[y];
  }
  const out = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) f[x] = grid[y * cols + x];
    edt1d(f, cols, d, v, z);
    for (let x = 0; x < cols; x++) out[y * cols + x] = Math.sqrt(d[x]);
  }
  return out;
}

/** Signed distance to the letters' outline, in cells: positive inside the letters, negative outside. */
function signedDistance({ cols, rows, data }: Mask) {
  const n = cols * rows;
  const inside = new Uint8Array(n), outside = new Uint8Array(n);
  for (let i = 0; i < n; i++) (data[i] >= 0.5 ? inside : outside)[i] = 1;
  const toIn = distanceTo(inside, cols, rows), toOut = distanceTo(outside, cols, rows);
  const sd = new Float32Array(n);
  for (let i = 0; i < n; i++) sd[i] = inside[i] ? toOut[i] - 0.5 : 0.5 - toIn[i];
  return sd;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One line + one gap measures about this many times the spacing implied by `lines`. */
const PERIOD = 1.27;
/** Stripe spacing ≈ this × the activator blur radius (two box passes, inhibitor 2× wider). */
const SPACING_PER_RADIUS = 4.4;

/**
 * Line spacing (in mask cells) away from the text and on it, the signed distance to the letters'
 * outline, and from it a density per cell (1 = finest lines): inside the letters (fill), around
 * the outline (outline) or both.
 */
export function textDensity(mask: Mask, s: MazeSettings) {
  const { cols, rows } = mask;
  const n = cols * rows;
  const coarse = cols / Math.max(2, s.lines);
  const hasText = mask.data.some((m) => m >= 0.5);
  const fine = hasText ? coarse / Math.max(1, s.contrast) : coarse;
  const sd = hasText ? signedDistance(mask) : new Float32Array(n).fill(-1e6);
  const soft = Math.max(1, coarse * 0.35 * s.soften);
  const band = Math.max(1, coarse * s.band);
  const densityAt = (d: number) => {
    const fill = smoothstep(-soft, soft, d);
    const edge = Math.exp(-((d / band) ** 2));
    return s.style === 'fill' ? fill : s.style === 'outline' ? edge : Math.max(fill, edge);
  };
  const density = new Float32Array(n);
  for (let i = 0; i < n; i++) density[i] = densityAt(sd[i]);
  return { coarse, fine, sd, density, densityAt };
}

/** Variations of the field for the one-line method (./maze-grow.ts). */
export type FieldOptions = {
  /** Simulation steps (default: the settings' steps). */
  steps?: number;
  /** Blur the starting noise over this many line spacings: bigger = longer, calmer stripes. */
  smoothStart?: number;
  /** Follow letters only inside the letters (no rings around them). */
  followInside?: boolean;
};

/** Runs the pattern and returns the field `u` (−1…1) and how dense each cell is (0–1). */
export function mazeField(mask: Mask, s: MazeSettings, opts: FieldOptions = {}) {
  const { cols, rows } = mask;
  const n = cols * rows;
  const rand = rng(s.seed);
  const { coarse, fine, sd, density, densityAt } = textDensity(mask, s);

  // Start: stripes parallel to the outline (with a pen line right on it), fading into random
  // noise away from the text. The stripe width follows the density, so the phase is the integral
  // of 1 / period along the distance, kept in a lookup table.
  const STEP = 0.25;
  const reach = coarse * 0.5;
  let lo = 0, hi = 0;
  for (let i = 0; i < n; i++) {
    if (sd[i] < lo) lo = sd[i];
    if (sd[i] > hi) hi = sd[i];
  }
  lo = Math.max(lo, -reach * 6);
  const period = (d: number) => PERIOD * coarse * (fine / coarse) ** densityAt(d);
  const table = new Float32Array(Math.ceil((hi - lo) / STEP) + 2);
  const zero = Math.round(-lo / STEP);
  for (let k = zero + 1; k < table.length; k++) table[k] = table[k - 1] + STEP / period(lo + (k - 0.5) * STEP);
  for (let k = zero - 1; k >= 0; k--) table[k] = table[k + 1] - STEP / period(lo + (k + 0.5) * STEP);
  const u = new Float32Array(n);
  const tmp = new Float32Array(n), sums = new Float64Array(cols);
  let noise: Float32Array = new Float32Array(n);
  for (let i = 0; i < n; i++) noise[i] = rand() * 2 - 1;
  if (opts.smoothStart) {
    // Smooth noise: big soft blobs, so the stripes start along long, gently curving lines.
    noise = blur(noise, new Float32Array(n), cols, rows, coarse * opts.smoothStart, tmp, sums);
    let max = 1e-9;
    for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(noise[i]));
    for (let i = 0; i < n; i++) noise[i] /= max;
  }
  for (let i = 0; i < n; i++) {
    const d = sd[i];
    if (d < lo) {
      u[i] = noise[i] * 0.6;
      continue;
    }
    const phase = table[Math.min(table.length - 1, Math.round((d - lo) / STEP))];
    const follow = s.align * (d >= 0 ? 1 : opts.followInside ? 0 : Math.exp(d / reach));
    u[i] = follow * Math.sin(2 * Math.PI * phase) + (1 - follow * 0.85) * noise[i] * 0.6;
  }

  // Blur radii: a ladder that doubles from the finest radius up past the coarsest, so the
  // inhibitor of each level (2× wider) is simply the next level. Each cell mixes the two levels
  // around its own radius, so the stripe width changes smoothly with the density.
  const rf = Math.max(0.6, fine / SPACING_PER_RADIUS), rc = Math.max(0.6, coarse / SPACING_PER_RADIUS);
  const span = Math.log2(rc / rf);
  const levels = Math.ceil(span - 1e-6) + 1;
  const blurs = Array.from({ length: levels + 1 }, () => new Float32Array(n));
  const radii = blurs.map((_, j) => rf * 2 ** j);
  const level = new Float32Array(n);
  for (let i = 0; i < n; i++) level[i] = (1 - density[i]) * span;

  const dt = 0.12;
  const steps = opts.steps ?? s.steps;
  for (let it = 0; it < steps; it++) {
    for (let j = 0; j < blurs.length; j++) blur(u, blurs[j], cols, rows, radii[j], tmp, sums);
    let mean = 0;
    for (let i = 0; i < n; i++) {
      const t = level[i];
      const j = Math.min(levels - 1, Math.floor(t)), f = t - j;
      let v = blurs[j][i] - blurs[j + 1][i];
      if (f > 0) v = v * (1 - f) + (blurs[j + 1][i] - blurs[j + 2][i]) * f;
      // Move towards whichever wins, with a soft sign so it settles instead of flickering.
      const push = v * 40;
      u[i] += dt * (push > 1 ? 1 : push < -1 ? -1 : push);
      mean += u[i];
    }
    // Keep the field balanced (a maze, not spots) and between −1 and 1.
    mean /= n;
    for (let i = 0; i < n; i++) {
      const w = u[i] - mean;
      u[i] = w > 1 ? 1 : w < -1 ? -1 : w;
    }
  }
  // A light blur so the traced lines come out smooth instead of following single cells.
  blur(u, blurs[0], cols, rows, Math.max(0.5, rf * 0.6), tmp, sums);
  return { u: blurs[0], density };
}

/**
 * Marching squares on the iso-line u = 0, chained into polylines. Points are in grid units
 * (x = column, y = row). With `split`, cells touching only at a corner count as apart.
 */
export function contours(u: Float32Array, cols: number, rows: number, split = false): { pts: Pt[]; closed: boolean }[] {
  // Every crossing sits on a grid edge; edges get ids (horizontal ones first, then vertical).
  const hId = (x: number, y: number) => y * (cols - 1) + x;
  const vBase = rows * (cols - 1);
  const vId = (x: number, y: number) => vBase + y * cols + x;
  const val = (x: number, y: number) => u[y * cols + x];
  const cross = (a: number, b: number) => a / (a - b);
  const point = (id: number): Pt => {
    if (id < vBase) {
      const y = Math.floor(id / (cols - 1)), x = id - y * (cols - 1);
      return [x + cross(val(x, y), val(x + 1, y)), y];
    }
    const j = id - vBase, y = Math.floor(j / cols), x = j - y * cols;
    return [x, y + cross(val(x, y), val(x, y + 1))];
  };

  // Each edge links to at most two others (through the cells on either side).
  const links = new Map<number, number[]>();
  const link = (a: number, b: number) => {
    let la = links.get(a);
    if (!la) links.set(a, (la = []));
    la.push(b);
    let lb = links.get(b);
    if (!lb) links.set(b, (lb = []));
    lb.push(a);
  };
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const a = val(x, y), b = val(x + 1, y), c = val(x + 1, y + 1), d = val(x, y + 1);
      const code = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const top = hId(x, y), right = vId(x + 1, y), bottom = hId(x, y + 1), left = vId(x, y);
      switch (code) {
        case 1: case 14: link(left, bottom); break;
        case 2: case 13: link(bottom, right); break;
        case 3: case 12: link(left, right); break;
        case 4: case 11: link(top, right); break;
        case 6: case 9: link(top, bottom); break;
        case 7: case 8: link(left, top); break;
        case 5: case 10: {
          // Saddle: the centre value decides which corners connect.
          const centre = split ? -1 : (a + b + c + d) / 4;
          if ((centre > 0) === (code === 5)) { link(left, top); link(bottom, right); }
          else { link(left, bottom); link(top, right); }
          break;
        }
      }
    }
  }

  // Walk the chains: open ones first (from an end with one link), then closed loops.
  const used = new Set<number>();
  const out: { pts: Pt[]; closed: boolean }[] = [];
  const walk = (start: number) => {
    const ids = [start];
    used.add(start);
    let prev = -1, cur = start;
    for (;;) {
      const next = (links.get(cur) ?? []).find((k) => k !== prev && !used.has(k));
      if (next === undefined) break;
      ids.push(next);
      used.add(next);
      prev = cur;
      cur = next;
    }
    const closed = ids.length > 2 && (links.get(cur) ?? []).includes(start);
    if (closed) ids.push(start);
    return { pts: ids.map(point), closed };
  };
  for (const [id, l] of links) if (l.length === 1 && !used.has(id)) out.push(walk(id));
  for (const id of links.keys()) if (!used.has(id)) out.push(walk(id));
  return out;
}

/** One round of Chaikin corner cutting. Open lines keep their ends; closed ones stay closed. */
export function chaikin(pts: Pt[], closed: boolean): Pt[] {
  if (pts.length < 3) return pts;
  const out: Pt[] = closed ? [] : [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    out.push([0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by], [0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by]);
  }
  out.push(closed ? out[0] : pts[pts.length - 1]);
  return out;
}

/** Ramer–Douglas–Peucker on one piece of a polyline. */
function rdp(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop()!;
    const [ax, ay] = pts[i0], [bx, by] = pts[i1];
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy);
    let best = -1, bestD = tol;
    for (let i = i0 + 1; i < i1; i++) {
      // Distance to the chord (or to its start when the chord is a closed loop of length 0).
      const d = len > 1e-9
        ? Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / len
        : Math.hypot(pts[i][0] - ax, pts[i][1] - ay);
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([i0, best], [best, i1]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * Ramer–Douglas–Peucker simplification, in pieces of a few hundred points so a very long,
 * winding line stays fast (one piece can cost up to its length squared).
 */
export function simplify(pts: Pt[], tol: number): Pt[] {
  const PIECE = 256;
  if (pts.length <= PIECE) return rdp(pts, tol);
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i += PIECE - 1) {
    const part = rdp(pts.slice(i, Math.min(pts.length, i + PIECE)), tol);
    out.push(...(out.length ? part.slice(1) : part));
  }
  return out;
}

const lengthOf = (pts: Pt[]) => {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
};

const dist2 = (a: Pt, b: Pt) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/** Greedy nearest-next order (open lines may be drawn backwards), so the pen travels less. */
function travelOrder(strokes: Pt[][]): Pt[][] {
  const done = new Uint8Array(strokes.length);
  const out: Pt[][] = [];
  let at: Pt = [0, 0];
  for (let k = 0; k < strokes.length; k++) {
    let best = 0, bestD = Infinity, flip = false;
    for (let i = 0; i < strokes.length; i++) {
      if (done[i]) continue;
      const st = strokes[i];
      const d0 = dist2(at, st[0]), d1 = dist2(at, st[st.length - 1]);
      if (d0 < bestD) { bestD = d0; best = i; flip = false; }
      if (d1 < bestD) { bestD = d1; best = i; flip = true; }
    }
    done[best] = 1;
    const st = flip ? [...strokes[best]].reverse() : strokes[best];
    out.push(st);
    at = st[st.length - 1];
  }
  return out;
}

export type MazeResult = { strokes: Pt[][]; points: number };

/**
 * Grid point → 0–1 field coordinates, clamped: smoothing and the soft edge push can leave points
 * a hair outside the grid, and Rhino's bridge rejects anything outside 0–1 (NaN becomes 0).
 */
export const toUnit = ([x, y]: Pt, cols: number, rows: number): Pt => {
  const unit = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
  return [unit(x / (cols - 1)), unit(y / (rows - 1))];
};

/** From a text mask to pen strokes in 0–1 over the field. */
export function maze(mask: Mask, s: MazeSettings): MazeResult {
  const { cols, rows } = mask;
  const { u } = mazeField(mask, s);
  const strokes: Pt[][] = [];
  const minLen = (s.minLength / 100) * cols;
  for (const { pts, closed } of contours(u, cols, rows)) {
    if (lengthOf(pts) < minLen) continue;
    const smooth = chaikin(chaikin(pts, closed), closed);
    strokes.push(simplify(smooth, 0.12).map((p) => toUnit(p, cols, rows)));
  }
  const ordered = travelOrder(strokes);
  return { strokes: ordered, points: ordered.reduce((k, st) => k + st.length, 0) };
}
