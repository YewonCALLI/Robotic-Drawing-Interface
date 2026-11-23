/**
 * Hatch filter: split a photo into a few tones, cut each tone into regions, and fill every region
 * with parallel lines. Darker tones get tighter lines; each region can get its own angle, like a
 * pen-and-ruler drawing. Optional contour lines trace the borders between tones.
 *
 * Everything works on a small grayscale grid (`detail` columns wide). Output strokes are in 0–1
 * over the photo (x / width, y / height), ready for a Layer.
 */

export type HatchSettings = {
  /** Grid width in samples; more = finer regions, slower. */
  detail: number;
  /** How many tones the photo is split into (2–8). */
  tones: number;
  /** Line spacing of the darkest tone, in thousandths of the photo width. */
  minGap: number;
  /** Line spacing of the lightest hatched tone, in thousandths of the photo width. */
  maxGap: number;
  /** Blur before splitting into tones: bigger = rounder, simpler regions. */
  smooth: number;
  /** Regions smaller than this (in % of the photo × 10) melt into their neighbours. */
  minArea: number;
  /** Each region gets its own angle (on) or each tone shares one angle (off). */
  vary: boolean;
  /** Changes which angle each region gets. */
  seed: number;
  /** Draw contour lines along the borders between tones. */
  outlines: boolean;
  /** Leave the lightest tone empty (paper white). */
  blankLight: boolean;
  /** Swap dark and light. */
  invert: boolean;
  /**
   * Split by colour (on): pixels are grouped by their real colour, so red and green of the same
   * brightness become different tones. Off: only brightness counts.
   */
  colors: boolean;
  /** How many of the darkest tones get a grid (a second set of lines at 90°) instead of single lines. */
  gridTones: number;
};

export const DEFAULT_HATCH: HatchSettings = {
  detail: 180,
  tones: 5,
  minGap: 15,
  maxGap: 50,
  smooth: 2,
  minArea: 4,
  vary: true,
  seed: 0,
  outlines: true,
  blankLight: true,
  invert: false,
  colors: true,
  gridTones: 1,
};

export type Pt = [number, number];
export type HatchResult = { strokes: Pt[][]; regions: number; points: number };

const ANGLES = [0, 30, 45, 60, 90, 120, 135, 150].map((d) => (d * Math.PI) / 180);

/** Grayscale (0 = black, 1 = white) of the photo at `cols` wide. Transparent pixels count as white. */
export function sampleGray(image: HTMLImageElement | HTMLCanvasElement, cols: number) {
  const iw = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
  const ih = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
  const w = Math.max(8, Math.round(cols));
  const h = Math.max(8, Math.round((cols * ih) / iw));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
  }
  return { w, h, gray, data };
}

/** sRGB pixels → CIE Lab channels (L 0–100, a/b about ±100). Lab distances match how different colours look. */
export function toLab(data: Uint8ClampedArray, n: number) {
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  for (let i = 0; i < n; i++) {
    const r = lin(data[i * 4] / 255), g = lin(data[i * 4 + 1] / 255), b = lin(data[i * 4 + 2] / 255);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    L[i] = 116 * y - 16;
    A[i] = 500 * (x - y);
    B[i] = 200 * (y - z);
  }
  return [L, A, B];
}

/**
 * Group pixels into K colour clusters (k-means in Lab) and number them by lightness:
 * 0 = darkest cluster. The palette is learned from the unblurred colours (blur would invent
 * in-between colours at every border), then the smoothed pixels are assigned to it, so regions
 * stay clean. Seeded and best of several starts, so the same photo always splits the same way.
 */
export function colorLevels(raw: Float32Array[], smooth: Float32Array[], K: number, invert: boolean): Uint8Array {
  const n = raw[0].length;
  const stride = Math.max(1, Math.floor(n / 15000));
  const sample: number[] = [];
  for (let i = 0; i < n; i += stride) sample.push(i);

  const dist = (ch: Float32Array[], i: number, c: number[]) =>
    (ch[0][i] - c[0]) ** 2 + (ch[1][i] - c[1]) ** 2 + (ch[2][i] - c[2]) ** 2;
  const nearest = (ch: Float32Array[], i: number, centers: number[][]) => {
    let bi = 0, bd = Infinity;
    for (let k = 0; k < centers.length; k++) {
      const d = dist(ch, i, centers[k]);
      if (d < bd) { bd = d; bi = k; }
    }
    return [bi, bd] as const;
  };

  let rnd = 12345;
  const random = () => ((rnd = (Math.imul(rnd, 1103515245) + 12345) >>> 0) / 4294967296);

  let bestCenters: number[][] = [];
  let bestCost = Infinity;
  for (let attempt = 0; attempt < 4; attempt++) {
    // k-means++ start: spread the first centres across the colours present.
    const centers: number[][] = [];
    const pick = (i: number) => centers.push([raw[0][i], raw[1][i], raw[2][i]]);
    pick(sample[Math.floor(random() * sample.length)]);
    const far = new Float64Array(sample.length).fill(Infinity);
    while (centers.length < K) {
      let total = 0;
      sample.forEach((i, j) => {
        far[j] = Math.min(far[j], dist(raw, i, centers[centers.length - 1]));
        total += far[j];
      });
      if (total === 0) { pick(sample[0]); continue; }
      let r = random() * total, j = 0;
      while (j < sample.length - 1 && (r -= far[j]) > 0) j++;
      pick(sample[j]);
    }

    let cost = 0;
    for (let iter = 0; iter < 15; iter++) {
      const sum = centers.map(() => [0, 0, 0, 0]);
      cost = 0;
      for (const i of sample) {
        const [k, d] = nearest(raw, i, centers);
        cost += d;
        const s = sum[k];
        s[0] += raw[0][i]; s[1] += raw[1][i]; s[2] += raw[2][i]; s[3]++;
      }
      sum.forEach((s, k) => {
        if (s[3]) centers[k] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
      });
    }
    if (cost < bestCost) { bestCost = cost; bestCenters = centers; }
  }

  // Rank clusters by lightness so tone 0 is the darkest colour.
  const order = bestCenters.map((c, k) => [c[0], k]).sort((a, b) => (invert ? b[0] - a[0] : a[0] - b[0]));
  const rank = new Uint8Array(K);
  order.forEach(([, k], r) => (rank[k] = r));
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = rank[nearest(smooth, i, bestCenters)[0]];
  return out;
}

/** Stretch to the 2nd–98th percentile so every photo uses the full range of tones. */
export function autoLevels(g: Float32Array) {
  const sorted = Float32Array.from(g).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.floor(sorted.length * 0.98)];
  const span = Math.max(1e-3, hi - lo);
  for (let i = 0; i < g.length; i++) g[i] = Math.min(1, Math.max(0, (g[i] - lo) / span));
}

/** Separable box blur, run twice (close to a Gaussian). */
export function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r <= 0) return src;
  let a: Float32Array = src;
  let b: Float32Array = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0, n = 0;
        for (let k = -r; k <= r; k++) {
          const xx = x + k;
          if (xx >= 0 && xx < w) { s += a[y * w + xx]; n++; }
        }
        b[y * w + x] = s / n;
      }
    }
    [a, b] = [b, a];
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        let s = 0, n = 0;
        for (let k = -r; k <= r; k++) {
          const yy = y + k;
          if (yy >= 0 && yy < h) { s += a[yy * w + x]; n++; }
        }
        b[y * w + x] = s / n;
      }
    }
    [a, b] = [b, a];
  }
  return a;
}

/** Connected regions (4-neighbour) of equal tone. Returns a label per pixel and each label's tone. */
function regions(level: Uint8Array, w: number, h: number) {
  const label = new Int32Array(w * h).fill(-1);
  const tone: number[] = [];
  const size: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < label.length; i++) {
    if (label[i] >= 0) continue;
    const id = tone.length;
    tone.push(level[i]);
    let n = 0;
    label[i] = id;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!;
      n++;
      const x = p % w, y = (p - x) / w;
      const near = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of near) {
        if (q >= 0 && label[q] < 0 && level[q] === level[i]) {
          label[q] = id;
          stack.push(q);
        }
      }
    }
    size.push(n);
  }
  return { label, tone, size };
}

/**
 * Grow the big regions into the weak ones, so they become part of whatever surrounds them.
 * Weak = smaller than `minSize` pixels, or thinner than `minThick` pixels on average (thin bands,
 * like the halo of in-between tones around a soft edge, would only hold tiny lines).
 */
function absorbSmall(level: Uint8Array, w: number, h: number, minSize: number, minThick = 0): Uint8Array {
  const { label, tone, size } = regions(level, w, h);
  // Border length of each region (pixel edges touching another region; the frame doesn't count).
  const border = new Float64Array(tone.length);
  for (let i = 0; i < label.length; i++) {
    const x = i % w;
    if (x < w - 1 && label[i + 1] !== label[i]) { border[label[i]]++; border[label[i + 1]]++; }
    if (i + w < label.length && label[i + w] !== label[i]) { border[label[i]]++; border[label[i + w]]++; }
  }
  // A strip of width t and length L has area L·t and border ≈ 2L, so thickness ≈ 2·area / border.
  const strong = size.map((n, id) => n >= minSize && (border[id] === 0 || (2 * n) / border[id] >= minThick));
  const owner = new Int32Array(w * h).fill(-1);
  let queue: number[] = [];
  for (let i = 0; i < owner.length; i++) {
    if (strong[label[i]]) {
      owner[i] = label[i];
      queue.push(i);
    }
  }
  if (!queue.length) return level;
  while (queue.length) {
    const next: number[] = [];
    for (const p of queue) {
      const x = p % w, y = (p - x) / w;
      const near = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of near) {
        if (q >= 0 && owner[q] < 0) {
          owner[q] = owner[p];
          next.push(q);
        }
      }
    }
    queue = next;
  }
  const out = new Uint8Array(level.length);
  for (let i = 0; i < out.length; i++) out[i] = tone[owner[i]];
  return out;
}

/** Small deterministic hash → 0..1, so angles stay put while you drag unrelated sliders. */
function hash(a: number, b: number) {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d);
  x ^= x >>> 12;
  return (x >>> 0) / 4294967296;
}

/** Fill one region with parallel segments at `angle`, `gap` pixels apart (lines aligned to a global grid). */
/**
 * Shortest line worth drawing (pixels): 4% of the photo width, and never shorter than most of
 * the line spacing, so no little stubs or dots are left in narrow corners of a region.
 */
export const minStroke = (w: number, gap: number) => Math.max(w * 0.04, gap * 1.2);

function hatchRegion(
  label: Int32Array, w: number, h: number, id: number,
  box: [number, number, number, number], angle: number, gap: number, out: Pt[][],
) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const nx = -dy, ny = dx;
  const [x0, y0, x1, y1] = box;
  const corners: Pt[] = [[x0, y0], [x1 + 1, y0], [x0, y1 + 1], [x1 + 1, y1 + 1]];
  let smin = Infinity, smax = -Infinity, tmin = Infinity, tmax = -Infinity;
  for (const [x, y] of corners) {
    const s = x * nx + y * ny, t = x * dx + y * dy;
    smin = Math.min(smin, s); smax = Math.max(smax, s);
    tmin = Math.min(tmin, t); tmax = Math.max(tmax, t);
  }
  const step = 0.5;
  const minLen = minStroke(w, gap);
  const inside = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    return xi >= 0 && yi >= 0 && xi < w && yi < h && label[yi * w + xi] === id;
  };
  for (let s = Math.ceil(smin / gap) * gap; s <= smax; s += gap) {
    let start = NaN; // NaN = not inside a run (t can be negative)
    for (let t = tmin; t <= tmax + step; t += step) {
      const x = s * nx + t * dx, y = s * ny + t * dy;
      const on = t <= tmax && inside(x, y);
      if (on && Number.isNaN(start)) start = t;
      if (!on && !Number.isNaN(start)) {
        const end = t - step;
        if (end - start >= minLen) {
          out.push([
            [(s * nx + start * dx) / w, (s * ny + start * dy) / h],
            [(s * nx + end * dx) / w, (s * ny + end * dy) / h],
          ]);
        }
        start = NaN;
      }
    }
  }
}

/** Ramer–Douglas–Peucker in pixel units. */
function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay);
    let best = -1, far = tol;
    for (let i = a + 1; i < b; i++) {
      // distance to the segment a–b, or to point a when the chain is a closed loop
      const d = len < 1e-9
        ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay)
        : Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      if (d > far) { far = d; best = i; }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * Marching squares: every segment of the iso-line of `field` at `iso` (pixel units), handed to
 * `add`. The frame is padded by repeating the edge pixels, so the photo's border is not traced.
 */
function isoSegments(field: Float32Array, w: number, h: number, iso: number, add: (p: Pt, q: Pt) => void) {
  const W = w + 2, H = h + 2;
  const f = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      f[y * W + x] = field[Math.min(h - 1, Math.max(0, y - 1)) * w + Math.min(w - 1, Math.max(0, x - 1))];
    }
  }
  // Point on the edge from grid point (x, y) to (x2, y2), in pixel-centre coordinates.
  const at = (x: number, y: number, x2: number, y2: number): Pt => {
    const v0 = f[y * W + x], v1 = f[y2 * W + x2];
    const t = Math.abs(v1 - v0) < 1e-9 ? 0.5 : (iso - v0) / (v1 - v0);
    return [x + (x2 - x) * t - 0.5, y + (y2 - y) * t - 0.5];
  };
  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const tl = f[y * W + x], tr = f[y * W + x + 1], br = f[(y + 1) * W + x + 1], bl = f[(y + 1) * W + x];
      const c = (tl < iso ? 8 : 0) | (tr < iso ? 4 : 0) | (br < iso ? 2 : 0) | (bl < iso ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const T = () => at(x, y, x + 1, y), B = () => at(x, y + 1, x + 1, y + 1);
      const L = () => at(x, y, x, y + 1), R = () => at(x + 1, y, x + 1, y + 1);
      const mid = (tl + tr + br + bl) / 4 < iso;
      switch (c) {
        case 1: case 14: add(L(), B()); break;
        case 2: case 13: add(B(), R()); break;
        case 3: case 12: add(L(), R()); break;
        case 4: case 11: add(T(), R()); break;
        case 6: case 9: add(T(), B()); break;
        case 7: case 8: add(L(), T()); break;
        case 5: if (mid) { add(L(), T()); add(B(), R()); } else { add(T(), R()); add(L(), B()); } break;
        case 10: if (mid) { add(T(), R()); add(L(), B()); } else { add(L(), T()); add(B(), R()); } break;
      }
    }
  }
}

/**
 * Join segments that share endpoints into polylines. Identical segments (the same border found
 * from two thresholds) are kept once, so every border is drawn a single time.
 */
class SegmentChainer {
  private pos = new Map<string, Pt>();
  private links = new Map<string, string[]>();
  private seen = new Set<string>();
  private static key = ([x, y]: Pt) => `${Math.round(x * 100)},${Math.round(y * 100)}`;

  add = (p: Pt, q: Pt) => {
    const a = SegmentChainer.key(p), b = SegmentChainer.key(q);
    if (a === b) return;
    const seg = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (this.seen.has(seg)) return;
    this.seen.add(seg);
    for (const [k, other, pt] of [[a, b, p], [b, a, q]] as const) {
      this.pos.set(k, pt);
      const l = this.links.get(k);
      if (l) l.push(other); else this.links.set(k, [other]);
    }
  };

  chains(): Pt[][] {
    const used = new Set<string>();
    const segKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const lines: Pt[][] = [];
    const walk = (start: string) => {
      const chain: Pt[] = [this.pos.get(start)!];
      let cur = start;
      for (;;) {
        const next = this.links.get(cur)!.find((n) => !used.has(segKey(cur, n)));
        if (next === undefined) break;
        used.add(segKey(cur, next));
        chain.push(this.pos.get(next)!);
        cur = next;
      }
      if (chain.length > 1) lines.push(chain);
    };
    // Open ends and junctions first, so loops are only what's left.
    for (const [k, l] of this.links) if (l.length !== 2) for (let i = 0; i < l.length; i++) walk(k);
    for (const k of this.links.keys()) walk(k);
    return lines;
  }
}

/** Settings shared by every tone-based mode (Hatch, Parallel). */
export type ToneSettings = Pick<HatchSettings, 'detail' | 'tones' | 'smooth' | 'minArea' | 'invert' | 'colors'>;

/** The photo split into K tones (0 = darkest), with specks melted into their neighbours. */
export function toneMap(image: HTMLImageElement | HTMLCanvasElement, s: ToneSettings) {
  const { w, h, gray, data } = sampleGray(image, s.detail);
  const K = Math.max(2, Math.min(8, s.tones));
  let level: Uint8Array = new Uint8Array(w * h);

  if (s.colors) {
    const lab = toLab(data, w * h);
    level = colorLevels(lab, lab.map((c) => blur(c, w, h, s.smooth)), K, s.invert);
  } else {
    if (s.invert) for (let i = 0; i < gray.length; i++) gray[i] = 1 - gray[i];
    autoLevels(gray);
    const field = blur(gray, w, h, s.smooth);
    for (let i = 0; i < level.length; i++) level[i] = Math.min(K - 1, Math.floor(field[i] * K));
  }
  level = absorbSmall(level, w, h, Math.max(1, ((s.minArea / 1000) * w * h) | 0), w * 0.02);
  return { w, h, K, level };
}

/**
 * Contour lines along the borders between tones, in 0–1 over the photo. Each border is drawn
 * once (even where a dark tone meets a much lighter one), and tiny loops are dropped.
 */
export function toneOutlines(level: Uint8Array, w: number, h: number, K: number): Pt[][] {
  const chainer = new SegmentChainer();
  for (let i = 1; i < K; i++) {
    // Mask "tone ≥ i", softened a little so the contour is smooth instead of stair-stepped.
    const mask = blur(Float32Array.from(level, (v) => (v >= i ? 1 : 0)), w, h, 1);
    isoSegments(mask, w, h, 0.5, chainer.add);
  }
  const minLength = Math.max(6, w / 25); // drop small outline loops and stubs (4% of the width)
  const out: Pt[][] = [];
  for (const line of chainer.chains()) {
    let length = 0;
    for (let j = 1; j < line.length; j++) length += Math.hypot(line[j][0] - line[j - 1][0], line[j][1] - line[j - 1][1]);
    if (length < minLength) continue;
    const simple = simplify(line, 0.6);
    out.push(simple.map(([x, y]) => [Math.min(1, Math.max(0, x / w)), Math.min(1, Math.max(0, y / h))]));
  }
  return out;
}

export function hatch(image: HTMLImageElement | HTMLCanvasElement, s: HatchSettings): HatchResult {
  const { w, h, K, level } = toneMap(image, s);
  const { label, tone } = regions(level, w, h);
  const boxes = tone.map((): [number, number, number, number] => [Infinity, Infinity, -1, -1]);
  for (let i = 0; i < label.length; i++) {
    const x = i % w, y = (i - x) / w, b = boxes[label[i]];
    if (x < b[0]) b[0] = x;
    if (y < b[1]) b[1] = y;
    if (x > b[2]) b[2] = x;
    if (y > b[3]) b[3] = y;
  }

  const strokes: Pt[][] = [];
  const hatched = s.blankLight ? K - 1 : K; // tones 0..hatched-1 get lines
  const pxPerUnit = w / 1000;
  tone.forEach((t, id) => {
    if (t >= hatched) return;
    const k = hatched > 1 ? t / (hatched - 1) : 0;
    const gap = Math.max(1, (s.minGap + (s.maxGap - s.minGap) * k) * pxPerUnit);
    const angle = s.vary
      ? ANGLES[Math.floor(hash(id, s.seed) * ANGLES.length)]
      : ANGLES[(t * 3 + s.seed) % ANGLES.length];
    hatchRegion(label, w, h, id, boxes[id], angle, gap, strokes);
    // Darkest tones: cross the lines at 90° so they read as a grid.
    if (t < s.gridTones) hatchRegion(label, w, h, id, boxes[id], angle + Math.PI / 2, gap, strokes);
  });

  if (s.outlines) strokes.push(...toneOutlines(level, w, h, K));

  const points = strokes.reduce((n, st) => n + st.length, 0);
  return { strokes, regions: tone.length, points };
}
