/**
 * Scribble filter: the photo drawn as one tangled line, like bent wire. Points are scattered over
 * the photo, more where it is darker, then a walk visits EVERY point exactly once, so the line
 * always covers the whole dark area however few lines you ask for — fewer lines just means
 * longer, sparser hops. Each hop goes to an unvisited point within reach, preferring (Flow) ones
 * that keep its direction and ones that are about to be left stranded, so it rarely has to jump.
 * Built for a pen plotter: by default it is a single stroke.
 */
import { autoLevels, blur, colorLevels, sampleGray, toLab, type Pt } from './hatch';

/** Every Scribble computation samples the photo at this width, so zone masks line up. */
const GRID = 240;

export type ScribbleSettings = {
  /** How many points the line passes through (each once). More = denser; it always covers everything. */
  points: number;
  /** Pushes points into the dark areas: 1 = by brightness, higher = only the darkest parts. */
  contrast: number;
  /** Hop length relative to the spacing between points: 1 = long and wild, 10 = short and tight. */
  definition: number;
  /** 0 = every hop goes any direction; higher = the line keeps its direction, forming strands. */
  flow: number;
  /** One continuous stroke (on), or lift the pen on long jumps (off). */
  continuous: boolean;
  /** Changes the random scatter and walk. */
  seed: number;
  invert: boolean;
};

export const DEFAULT_SCRIBBLE: ScribbleSettings = {
  points: 2500,
  contrast: 2,
  definition: 5,
  flow: 4,
  continuous: true,
  seed: 0,
  invert: false,
};

export type ScribbleResult = { strokes: Pt[][]; points: number; jumps: number };

/** Small seeded random generator (mulberry32), so the same settings always draw the same line. */
function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `zone` (optional, from colorZones): only draw where it is 1. Inside a zone every pixel gets
 * line, darker ones more, so a light-coloured zone (a yellow shirt) is still filled.
 */
export function scribble(
  image: HTMLImageElement | HTMLCanvasElement, s: ScribbleSettings, zone?: Uint8Array,
): ScribbleResult {
  const { w, h, gray } = sampleGray(image, GRID);
  if (s.invert) for (let i = 0; i < gray.length; i++) gray[i] = 1 - gray[i];
  autoLevels(gray);
  const g = blur(gray, w, h, 1);

  // Darkness (0 = white, 1 = black), sharpened by Contrast.
  const dark = new Float32Array(w * h);
  let total = 0;
  for (let i = 0; i < dark.length; i++) {
    dark[i] = zone ? (zone[i] ? 0.3 + 0.7 * (1 - g[i]) ** s.contrast : 0) : (1 - g[i]) ** s.contrast;
    total += dark[i];
  }
  const empty = { strokes: [], points: 0, jumps: 0 };
  if (total < 1e-3) return empty;

  // 1. Scatter points, more where it's darker (rejection sampling, jittered inside the pixel).
  const random = rng(s.seed + 1);
  const pts: Pt[] = [];
  const want = Math.round(s.points);
  for (let tries = 0; pts.length < want && tries < want * 400; tries++) {
    const x = random() * w, y = random() * h;
    if (random() < dark[Math.floor(y) * w + Math.floor(x)]) pts.push([x, y]);
  }
  if (pts.length < 2) return empty;

  // 2. Hop reach, relative to the average spacing between points, so any number of points
  //    spreads over the whole dark area.
  let area = 0;
  for (let i = 0; i < dark.length; i++) area += dark[i];
  const spacing = Math.sqrt(area / pts.length);
  const reach = spacing * (1.5 + (10 - s.definition) * 1.2);

  // Grid of unvisited points (cell = reach), so "unvisited points nearby" is fast.
  const cols = Math.ceil(w / reach) + 1, rows = Math.ceil(h / reach) + 1;
  const bins: number[][] = Array.from({ length: cols * rows }, () => []);
  const where = new Int32Array(pts.length);
  const binOf = (p: Pt) => Math.floor(p[1] / reach) * cols + Math.floor(p[0] / reach);
  pts.forEach((p, i) => {
    const b = bins[binOf(p)];
    where[i] = b.length;
    b.push(i);
  });
  const d2 = (a: Pt, b: Pt) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  /** Unvisited points in the square of cells `ring` around p. */
  const around = (p: Pt, ring: number) => {
    const cx = Math.floor(p[0] / reach), cy = Math.floor(p[1] / reach);
    const found: number[] = [];
    for (let y = Math.max(0, cy - ring); y <= Math.min(rows - 1, cy + ring); y++) {
      for (let x = Math.max(0, cx - ring); x <= Math.min(cols - 1, cx + ring); x++) found.push(...bins[y * cols + x]);
    }
    return found;
  };

  // How many unvisited points each point still has within reach. Visiting low ones first means
  // the walk doesn't leave lonely points behind (which would force long jumps later).
  const left = new Int32Array(pts.length);
  pts.forEach((p, i) => {
    left[i] = around(p, 1).filter((j) => j !== i && d2(p, pts[j]) <= reach * reach).length;
  });
  const visit = (i: number) => {
    const b = bins[binOf(pts[i])];
    const last = b.pop()!;
    if (last !== i) {
      b[where[i]] = last;
      where[last] = where[i];
    }
    for (const j of around(pts[i], 1)) if (d2(pts[i], pts[j]) <= reach * reach) left[j]--;
  };

  // 3. Walk through every point once.
  let cur = Math.floor(random() * pts.length);
  visit(cur);
  let line: Pt[] = [pts[cur]];
  const strokes: Pt[][] = [];
  let jumps = 0;
  let dir: Pt = [0, 0];
  const maxRing = Math.max(cols, rows);
  for (let remaining = pts.length - 1; remaining > 0; remaining--) {
    const p = pts[cur];
    const pool = around(p, 1).filter((j) => d2(p, pts[j]) <= reach * reach);
    let next = -1;
    if (pool.length) {
      let best = Infinity;
      const looks = Math.min(pool.length, 4 + s.flow * 2);
      for (let k = 0; k < looks; k++) {
        const j = pool[Math.floor(random() * pool.length)];
        const dx = pts[j][0] - p[0], dy = pts[j][1] - p[1];
        const len = Math.hypot(dx, dy) || 1;
        const turn = 1 - (dx * dir[0] + dy * dir[1]) / len; // 0 = straight on, 2 = straight back
        const score = turn * s.flow * 0.3 + Math.min(left[j], 8) * 0.25 + random() * 1.5;
        if (score < best) { best = score; next = j; }
      }
    } else {
      // Nothing left in reach: jump to the closest unvisited point.
      let ring = 2;
      let far = around(p, ring);
      while (!far.length && ring < maxRing) far = around(p, ++ring);
      if (!far.length) break;
      next = far.reduce((a, b) => (d2(p, pts[a]) <= d2(p, pts[b]) ? a : b));
      jumps++;
      if (!s.continuous) {
        if (line.length > 1) strokes.push(line);
        line = [];
      }
    }
    const len = Math.hypot(pts[next][0] - p[0], pts[next][1] - p[1]) || 1;
    dir = [(pts[next][0] - p[0]) / len, (pts[next][1] - p[1]) / len];
    visit(next);
    line.push(pts[next]);
    cur = next;
  }
  if (line.length > 1) strokes.push(line);

  const out = strokes.map((st) => st.map(([x, y]): Pt => [x / w, y / h]));
  return { strokes: out, points: out.reduce((n, st) => n + st.length, 0), jumps };
}

/**
 * Split the photo into `n` colour zones (k-means in Lab, darkest first). Near-white pixels
 * (paper, a removed background) belong to no zone. Returns one 0/1 mask per zone and the
 * zone's average colour, so each line can draw its own zone in a matching marker.
 */
export function colorZones(image: HTMLImageElement | HTMLCanvasElement, n: number, smooth = 2) {
  const { w, h, data } = sampleGray(image, GRID);
  const lab = toLab(data, w * h);
  const soft = lab.map((c) => blur(c, w, h, smooth));
  // Only pixels with some ink: not near-white.
  const keep: number[] = [];
  for (let i = 0; i < w * h; i++) if (soft[0][i] < 90 || Math.hypot(soft[1][i], soft[2][i]) > 12) keep.push(i);
  const masks = Array.from({ length: n }, () => new Uint8Array(w * h));
  const sums = Array.from({ length: n }, () => [0, 0, 0, 0]);
  if (keep.length < n) return { masks, colors: sums.map((): [number, number, number] => [0, 0, 0]) };
  const pick = (ch: Float32Array[]) => ch.map((c) => Float32Array.from(keep, (i) => c[i]));
  const zoneOf = n === 1 ? new Uint8Array(keep.length) : colorLevels(pick(lab), pick(soft), n, false);
  keep.forEach((i, k) => {
    const z = zoneOf[k];
    masks[z][i] = 1;
    const t = sums[z];
    t[0] += data[i * 4]; t[1] += data[i * 4 + 1]; t[2] += data[i * 4 + 2]; t[3]++;
  });
  const colors = sums.map((t): [number, number, number] => (t[3] ? [t[0] / t[3], t[1] / t[3], t[2] / t[3]] : [0, 0, 0]));
  return { masks, colors };
}
