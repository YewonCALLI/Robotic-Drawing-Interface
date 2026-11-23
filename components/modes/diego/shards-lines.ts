/**
 * Shards (no photo): the field is broken into triangles (some kept as four-sided pieces) or
 * irregular polygons, with a small gap between them. Every piece is filled with its own family
 * of parallel lines: its own angle, its own spacing, and sometimes a gentle bend. Lines too short
 * for a marker are dropped. With several colours, every piece takes one of them at random.
 */
import type { Pt } from './hatch';

export type ShardShape = 'triangles' | 'polygons';
export const SHARD_SHAPES: { id: ShardShape; label: string }[] = [
  { id: 'triangles', label: 'Triangles' },
  { id: 'polygons', label: 'Polygons' },
];

export type ShardSettings = {
  shape: ShardShape;
  /** About how many pieces. */
  pieces: number;
  /** 0 = a regular grid, 1 = very uneven pieces. */
  irregular: number;
  /** Triangles: how many pairs stay joined as four-sided pieces (0–1). */
  quads: number;
  /** Gap between pieces, % of the field height. */
  gap: number;
  /** Line spacing inside a piece, % of the field height: each piece picks between min and max. */
  minGap: number;
  maxGap: number;
  /** How much some pieces bend their lines (0 = all straight). */
  bend: number;
  /** Share of pieces left empty (0–0.6). */
  empty: number;
  /** Shortest line kept, % of the field height (no tiny marks). */
  minLine: number;
  seed: number;
};

export const DEFAULT_SHARDS: ShardSettings = {
  shape: 'triangles',
  pieces: 40,
  irregular: 0.7,
  quads: 0.35,
  gap: 1.8,
  minGap: 1.4,
  maxGap: 2.6,
  bend: 0.35,
  empty: 0,
  minLine: 1.5,
  seed: 1,
};

export type ShardResult = { layers: Pt[][][]; pieces: number; points: number };

function rng(seed: number) {
  let a = (seed * 0x9e3779b1) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const area2 = (p: Pt[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);

/** Keeps the part of convex polygon `poly` where (p − o)·n ≥ 0. */
function clipHalf(poly: Pt[], o: Pt, n: Pt): Pt[] {
  const out: Pt[] = [];
  const side = (p: Pt) => (p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const sa = side(a), sb = side(b);
    if (sa >= 0) out.push(a);
    if ((sa >= 0) !== (sb >= 0)) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** Shrinks a convex polygon by moving every edge inward by `d`. */
function inset(poly: Pt[], d: number): Pt[] {
  const ccw = area2(poly) > 0 ? 1 : -1;
  let out = poly;
  for (let i = 0; i < poly.length && out.length >= 3; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-9) continue;
    // Inward normal of edge a→b.
    const n: Pt = [(-(b[1] - a[1]) / L) * ccw, ((b[0] - a[0]) / L) * ccw];
    out = clipHalf(out, [a[0] + n[0] * d, a[1] + n[1] * d], n);
  }
  return out;
}

/** Triangles from a jittered grid, each square split on a random diagonal (or kept whole). */
function triangles(A: number, s: ShardSettings, rnd: () => number): Pt[][] {
  // Each square gives ~1.65 pieces on average (some stay whole).
  const squares = Math.max(1, s.pieces / (2 - s.quads));
  const cols = Math.max(1, Math.round(Math.sqrt(squares * A)));
  const rows = Math.max(1, Math.round(squares / cols));
  const cw = A / cols, ch = 1 / rows;
  const P: Pt[][] = [];
  for (let j = 0; j <= rows; j++) {
    P.push([]);
    for (let i = 0; i <= cols; i++) {
      // Edge points only move along the edge, so the field stays a clean rectangle.
      const jx = i > 0 && i < cols ? (rnd() - 0.5) * cw * 0.8 * s.irregular : 0;
      const jy = j > 0 && j < rows ? (rnd() - 0.5) * ch * 0.8 * s.irregular : 0;
      P[j].push([i * cw + jx, j * ch + jy]);
    }
  }
  const out: Pt[][] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = P[j][i], b = P[j][i + 1], c = P[j + 1][i + 1], d = P[j + 1][i];
      const quad = [a, b, c, d];
      // A jittered square can be concave; only keep it whole when it is convex.
      if (rnd() < s.quads && isConvex(quad)) out.push(quad);
      else if (rnd() < 0.5) out.push([a, b, c], [a, c, d]);
      else out.push([a, b, d], [b, c, d]);
    }
  }
  return out;
}

function isConvex(p: Pt[]) {
  let sign = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length];
    const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-12) continue;
    if (sign && Math.sign(z) !== sign) return false;
    sign = Math.sign(z);
  }
  return true;
}

/** Voronoi cells of jittered grid points: irregular convex polygons. */
function polygons(A: number, s: ShardSettings, rnd: () => number): Pt[][] {
  const cols = Math.max(1, Math.round(Math.sqrt(s.pieces * A)));
  const rows = Math.max(1, Math.round(s.pieces / cols));
  const cw = A / cols, ch = 1 / rows;
  const sites: Pt[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      sites.push([(i + 0.5 + (rnd() - 0.5) * s.irregular) * cw, (j + 0.5 + (rnd() - 0.5) * s.irregular) * ch]);
    }
  }
  const reach = 3 * Math.max(cw, ch);
  return sites.map((p) => {
    let poly: Pt[] = [[0, 0], [A, 0], [A, 1], [0, 1]];
    for (const q of sites) {
      if (q === p || Math.abs(q[0] - p[0]) > reach || Math.abs(q[1] - p[1]) > reach) continue;
      // Keep the side of the bisector nearer to p.
      const n: Pt = [p[0] - q[0], p[1] - q[1]];
      poly = clipHalf(poly, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], n);
      if (poly.length < 3) break;
    }
    return poly;
  });
}

function inside(poly: Pt[], ccw: number, x: number, y: number) {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if (((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) * ccw < 0) return false;
  }
  return true;
}

/** Parallel lines filling one convex piece. */
function fill(poly: Pt[], s: ShardSettings, rnd: () => number): Pt[][] {
  const ccw = area2(poly) > 0 ? 1 : -1;
  const ang = rnd() * Math.PI;
  const d: Pt = [Math.cos(ang), Math.sin(ang)];
  const n: Pt = [-d[1], d[0]];
  const gap = (s.minGap + (s.maxGap - s.minGap) * rnd()) / 100;
  const minLen = s.minLine / 100;
  const c: Pt = [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
  const along = poly.map((p) => (p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1]);
  const across = poly.map((p) => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1]);
  const t0 = Math.min(...along), t1 = Math.max(...along);
  const o0 = Math.min(...across), o1 = Math.max(...across);
  const half = (t1 - t0) / 2 || 1, tm = (t0 + t1) / 2;
  // Some pieces bow their lines into gentle arcs (all lines of a piece bend the same way).
  const bow = (rnd() < 0.5 ? -1 : 1) * s.bend * rnd() ** 1.5 * half * 0.35;
  // Bending pushes lines sideways, so scan a little further across.
  const pad = Math.abs(bow);
  const point = (o: number, t: number): Pt => {
    const q = (t - tm) / half;
    const off = o + bow * (1 - q * q);
    return [c[0] + n[0] * off + d[0] * t, c[1] + n[1] * off + d[1] * t];
  };
  const isIn = (o: number, t: number) => { const p = point(o, t); return inside(poly, ccw, p[0], p[1]); };
  // Bisection to the exact edge between an inside and an outside parameter.
  const edge = (o: number, tin: number, tout: number) => {
    for (let k = 0; k < 12; k++) { const m = (tin + tout) / 2; if (isIn(o, m)) tin = m; else tout = m; }
    return tin;
  };

  const lines: Pt[][] = [];
  const steps = bow ? 48 : 24;
  const dt = (t1 - t0) / steps;
  // Lines centred on the piece, `gap` apart.
  const first = Math.ceil((o0 - pad - (o0 + o1) / 2) / gap);
  for (let k = first; (o0 + o1) / 2 + k * gap <= o1 + pad; k++) {
    const o = (o0 + o1) / 2 + k * gap;
    let start: number | null = null;
    const flush = (end: number) => {
      if (start === null) return;
      const pts: Pt[] = [point(o, start)];
      if (bow) for (let t = start + dt * 3; t < end - dt; t += dt * 3) pts.push(point(o, t));
      pts.push(point(o, end));
      let L = 0;
      for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (L >= minLen) lines.push(pts);
      start = null;
    };
    let prevT = t0 - dt, prevIn = false;
    for (let i = 0; i <= steps + 1; i++) {
      const t = t0 - dt * 0.5 + i * dt;
      const now = isIn(o, t);
      if (now && !prevIn) start = i === 0 ? t : edge(o, t, prevT);
      if (!now && prevIn) flush(edge(o, prevT, t));
      prevT = t; prevIn = now;
    }
    if (prevIn) flush(prevT);
  }
  return lines;
}

/** `aspect` = field width / height. Returns one list of strokes per colour (0–1 coordinates). */
export function shards(s: ShardSettings, aspect: number, colors: number): ShardResult {
  const rnd = rng(s.seed * 7919 + 17);
  const A = aspect;
  const pieces = (s.shape === 'triangles' ? triangles(A, s, rnd) : polygons(A, s, rnd))
    .map((p) => inset(p, s.gap / 200))
    .filter((p) => p.length >= 3 && Math.abs(area2(p)) > 1e-6);
  const layers: Pt[][][] = Array.from({ length: Math.max(1, colors) }, () => []);
  let points = 0, used = 0;
  for (const p of pieces) {
    const pick = rnd(), color = Math.floor(rnd() * layers.length);
    const lines = fill(p, s, rnd);
    if (pick < s.empty || !lines.length) continue;
    used++;
    for (const st of lines) {
      layers[color].push(st.map(([x, y]): Pt => [x / A, y]));
      points += st.length;
    }
  }
  return { layers, pieces: used, points };
}
