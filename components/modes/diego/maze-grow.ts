/**
 * Maze Text as ONE continuous line.
 *
 *   1. Stripes: the maze field from ./maze-lines.ts (finer stripes on the text, running along the
 *      letters), started from smooth noise so the stripes come out long and gently curving.
 *   2. One shape: all the stripes on one side (u > 0) are joined into a single shape with no
 *      rings or holes — separate pieces are joined by short bridges, and every ring is cut once.
 *      The outline of such a shape is ONE closed line: it runs up one side of every stripe, turns
 *      round at its end and comes back down the other side, and closes along the frame.
 *   3. Relax: the line is treated like a thread that keeps its distance from itself (pushed away
 *      from other parts closer than the line spacing), stays smooth and resists bending. That
 *      rounds the corners and cuts into even curves with bulb-shaped ends.
 *
 * Works in mask cells (x = column, y = row); output is 0–1 over the field.
 */
import type { Pt } from './hatch';
import { chaikin, contours, mazeField, simplify, textDensity, type Mask, type MazeResult, type MazeSettings } from './maze-lines';

/** Distance between neighbouring points on the line, as a share of the local line spacing. */
const EDGE = 0.5;
/** Pull towards the rest distance between neighbours. */
const K_SPRING = 0.3;
/** Push away from other parts of the line closer than the line spacing. */
const K_REPEL = 0.35;
/** Resistance to bending (keeps curves round, gives the turns their bulb shape). */
const K_BEND = 0.06;
/** Largest move per step, as a share of the point spacing (keeps the line from crossing itself). */
const STEP_CAP = 0.4;
/** Steps of the stripe pattern (more than the maze default: longer, calmer stripes). */
const FIELD_STEPS = 150;
/** The starting noise is blurred over this many line spacings. */
const SMOOTH_START = 6;
/** Relaxation steps. */
const RELAX_STEPS = 110;
/** Steps between progress pictures. */
const PROGRESS_EVERY = 20;

/** A max-heap of cell ids ordered by `key[id]` (the same id may be pushed more than once). */
function heap(key: Float32Array) {
  let keys = new Float64Array(1024), ids = new Int32Array(1024), size = 0;
  return {
    get size() {
      return size;
    },
    push(i: number) {
      if (size === keys.length) {
        const k2 = new Float64Array(size * 2), i2 = new Int32Array(size * 2);
        k2.set(keys);
        i2.set(ids);
        keys = k2;
        ids = i2;
      }
      let c = size++;
      const v = key[i];
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (keys[p] >= v) break;
        keys[c] = keys[p];
        ids[c] = ids[p];
        c = p;
      }
      keys[c] = v;
      ids[c] = i;
    },
    pop() {
      const top = ids[0];
      const v = keys[--size], id = ids[size];
      let c = 0;
      for (;;) {
        let m = 2 * c + 1;
        if (m >= size) break;
        if (m + 1 < size && keys[m + 1] > keys[m]) m++;
        if (keys[m] <= v) break;
        keys[c] = keys[m];
        ids[c] = ids[m];
        c = m;
      }
      keys[c] = v;
      ids[c] = id;
      return top;
    },
  };
}

/**
 * The cells where `u > 0`, made into ONE shape without rings or holes, and its outline as one
 * closed line (grid units). Separate pieces are joined by the shortest bridges (3 cells wide);
 * then the shape is grown from its highest cell, highest first, adding only cells that touch it
 * in exactly one place — a cell that would close a ring stays out, which cuts the ring there.
 * A shape with no rings or holes has a single outline. The border cells always stay out, so the
 * line closes along the frame. Returns [] when there is nothing to trace.
 */
function oneLine(u: Float32Array, cols: number, rows: number): Pt[] {
  const n = cols * rows;
  const border = (i: number) => {
    const x = i % cols, y = (i / cols) | 0;
    return x === 0 || y === 0 || x === cols - 1 || y === rows - 1;
  };
  const allowed = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (u[i] > 0 && !border(i)) allowed[i] = 1;

  // Pieces (4-connected) and their edge cells.
  const label = new Int32Array(n).fill(-1);
  const edgesOf: number[][] = [];
  const queue = new Int32Array(n);
  const N4 = [1, -1, cols, -cols];
  for (let s0 = 0; s0 < n; s0++) {
    if (!allowed[s0] || label[s0] >= 0) continue;
    const id = edgesOf.length;
    const edge: number[] = [];
    let head = 0, tail = 0;
    queue[tail++] = s0;
    label[s0] = id;
    while (head < tail) {
      const i = queue[head++];
      let isEdge = false;
      for (const o of N4) {
        const j = i + o;
        if (allowed[j] && label[j] < 0) {
          label[j] = id;
          queue[tail++] = j;
        } else if (!allowed[j]) isEdge = true;
      }
      if (isEdge) edge.push(i);
    }
    edgesOf.push(edge);
  }
  if (!edgesOf.length) return [];
  // Compare only a sample of each piece's edge cells (fewer when there are many pieces).
  const samples = Math.max(16, Math.min(160, Math.floor(2000 / edgesOf.length)));
  for (let p = 0; p < edgesOf.length; p++) {
    const stride = Math.max(1, Math.ceil(edgesOf[p].length / samples));
    edgesOf[p] = edgesOf[p].filter((_, k) => k % stride === 0);
  }

  // Join the pieces with the shortest bridges (Prim's minimum spanning tree).
  const pieces = edgesOf.length;
  const joined = new Uint8Array(pieces);
  const best = new Float64Array(pieces).fill(Infinity);
  const bestFrom = new Int32Array(pieces), bestTo = new Int32Array(pieces);
  /** Closest edge cells between the newly joined piece `a` and every piece not joined yet. */
  const update = (a: number) => {
    for (let b = 0; b < pieces; b++) {
      if (joined[b]) continue;
      for (const i of edgesOf[a]) {
        const ax = i % cols, ay = (i / cols) | 0;
        for (const j of edgesOf[b]) {
          const d = (ax - (j % cols)) ** 2 + (ay - ((j / cols) | 0)) ** 2;
          if (d < best[b]) {
            best[b] = d;
            bestFrom[b] = i;
            bestTo[b] = j;
          }
        }
      }
    }
  };
  joined[0] = 1;
  update(0);
  for (let step = 1; step < pieces; step++) {
    let piece = -1;
    for (let b = 0; b < pieces; b++) if (!joined[b] && (piece < 0 || best[b] < best[piece])) piece = b;
    joined[piece] = 1;
    const from = bestFrom[piece], to = bestTo[piece];
    const ax = from % cols, ay = (from / cols) | 0, bx = to % cols, by = (to / cols) | 0;
    const len = Math.ceil(Math.sqrt(best[piece])) + 1;
    for (let t = 0; t <= len; t++) {
      const px = Math.round(ax + ((bx - ax) * t) / len), py = Math.round(ay + ((by - ay) * t) / len);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const qx = px + ox, qy = py + oy;
          if (qx > 0 && qy > 0 && qx < cols - 1 && qy < rows - 1) allowed[qy * cols + qx] = 1;
        }
      }
    }
    update(piece);
  }

  // Grow the shape from its highest cell, highest first, keeping it free of rings and holes.
  const inP = new Uint8Array(n);
  const queueByValue = heap(u);
  // Neighbours in order E, NE, N, NW, W, SW, S, SE.
  const OFF = [1, 1 - cols, -cols, -cols - 1, -1, cols - 1, cols, cols + 1];
  /** Yokoi connectivity number (4-connected shape): 1 = adding the cell keeps the shape simple. */
  const simple = (i: number) => {
    let c = 0;
    for (let q = 0; q < 8; q += 2) {
      const a = inP[i + OFF[q]], b = inP[i + OFF[q + 1]], d = inP[i + OFF[(q + 2) % 8]];
      c += a - a * b * d;
    }
    return c === 1;
  };
  let start = -1;
  for (let i = 0; i < n; i++) if (allowed[i] && (start < 0 || u[i] > u[start])) start = i;
  inP[start] = 1;
  for (const o of OFF) if (allowed[start + o]) queueByValue.push(start + o);
  while (queueByValue.size > 0) {
    const i = queueByValue.pop();
    if (inP[i] || !simple(i)) continue;
    inP[i] = 1;
    for (const o of OFF) if (allowed[i + o] && !inP[i + o]) queueByValue.push(i + o);
  }

  // Its outline, with crossings placed by the field where it agrees with the shape.
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = inP[i] ? Math.max(u[i], 0.05) : Math.min(u[i], -0.05);
  let loop: Pt[] = [];
  for (const { pts } of contours(v, cols, rows, true)) if (pts.length > loop.length) loop = pts;
  return loop;
}

/** Even points every `step` along a closed polyline. */
function resample(loop: Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  let carry = 0;
  for (let i = 0; i < loop.length - 1; i++) {
    const [ax, ay] = loop[i], [bx, by] = loop[i + 1];
    const len = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2);
    let t = carry;
    while (t < len) {
      out.push([ax + ((bx - ax) * t) / len, ay + ((by - ay) * t) / len]);
      t += step;
    }
    carry = t - len;
  }
  return out;
}

/** The largest value within `r` cells (a square window), for every cell. */
function maxFilter(src: Float32Array, W: number, H: number, r: number) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let m = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(W - 1, x + r); k++) m = Math.max(m, src[y * W + k]);
      tmp[y * W + x] = m;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let m = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r); k++) m = Math.max(m, tmp[k * W + x]);
      out[y * W + x] = m;
    }
  }
  return out;
}

/** Makes the line. `progress` gets a picture of it every few steps while it relaxes. */
export function grow(mask: Mask, s: MazeSettings, progress?: (r: MazeResult) => void): MazeResult {
  const { cols: W, rows: H } = mask;
  const { coarse, fine, density } = textDensity(mask, s);
  const ratio = fine / coarse;
  const spacing = new Float32Array(W * H);
  for (let i = 0; i < spacing.length; i++) spacing[i] = coarse * ratio ** density[i];
  const cellAt = (px: number, py: number) =>
    (py < 0 ? 0 : py >= H ? H - 1 : py | 0) * W + (px < 0 ? 0 : px >= W ? W - 1 : px | 0);
  const margin = coarse * 0.5;
  const smooth = s.smooth;

  // 1–2. Stripes, joined into one closed line.
  const { u } = mazeField(mask, s, { steps: FIELD_STEPS, smoothStart: SMOOTH_START, followInside: true });
  const traced = oneLine(u, W, H);
  if (traced.length < 10) return { strokes: [], points: 0 };

  // The line: points with links to the next and previous point (a closed loop).
  const cap = Math.ceil(traced.length * 4 + 1000);
  let x = new Float64Array(cap), y = new Float64Array(cap);
  let x2 = new Float64Array(cap), y2 = new Float64Array(cap);
  const next = new Int32Array(cap), prev = new Int32Array(cap);
  let n = 0;
  for (const [px, py] of resample(chaikin(traced, true), fine * EDGE)) {
    if (n >= cap - 1) break;
    x[n] = px;
    y[n] = py;
    n++;
  }
  const relink = () => {
    for (let k = 0; k < n; k++) {
      next[k] = k + 1 === n ? 0 : k + 1;
      prev[k] = k === 0 ? n - 1 : k - 1;
    }
  };
  relink();

  const si = new Float64Array(cap);
  const dx = new Float64Array(cap), dy = new Float64Array(cap);
  // Spatial hash with cells as wide as the finest spacing; wider spacings search more cells.
  const cs = Math.max(fine, coarse / 4);
  const gw = Math.ceil(W / cs) + 1, gh = Math.ceil(H / cs) + 1;
  const cellStart = new Int32Array(gw * gh + 1);
  const cellFill = new Int32Array(gw * gh);
  const cellItems = new Int32Array(cap);
  const cellOf = new Int32Array(cap);
  // Widest spacing near each cell (how far a neighbour's push can reach).
  const reachSpacing = maxFilter(spacing, W, H, Math.ceil(coarse));

  /** Renumbers the points in line order, dropping ones that crowd the previous point. */
  function compact() {
    let m = 0, i = 0;
    do {
      const e = EDGE * spacing[cellAt(x[i], y[i])];
      if (m === 0 || (x[i] - x2[m - 1]) ** 2 + (y[i] - y2[m - 1]) ** 2 >= (e * 0.45) ** 2) {
        x2[m] = x[i];
        y2[m] = y[i];
        m++;
      }
      i = next[i];
    } while (i !== 0);
    [x, x2] = [x2, x];
    [y, y2] = [y2, y];
    n = m;
    relink();
  }

  /** The line as one closed stroke in 0–1, lightly smoothed and simplified for the pen. */
  const picture = (): MazeResult => {
    compact();
    let loop: Pt[] = [];
    for (let k = 0; k < n; k++) loop.push([x[k], y[k]]);
    // A few rounds of neighbour averaging take out the last jitter (moves far less than the spacing).
    for (let r = 0; r < 3; r++) {
      loop = loop.map(([px, py], k): Pt => {
        const [ax, ay] = loop[(k + n - 1) % n], [bx, by] = loop[(k + 1) % n];
        return [px * 0.5 + (ax + bx) * 0.25, py * 0.5 + (ay + by) * 0.25];
      });
    }
    loop.push(loop[0]);
    const stroke = simplify(chaikin(loop, true), 0.15).map(([px, py]): Pt => [px / (W - 1), py / (H - 1)]);
    return { strokes: [stroke], points: stroke.length };
  };

  // 3. Relax.
  for (let it = 0; it < RELAX_STEPS; it++) {
    // Local spacing and spatial hash.
    cellStart.fill(0);
    for (let i = 0; i < n; i++) {
      si[i] = spacing[cellAt(x[i], y[i])];
      const c = Math.min(gh - 1, Math.max(0, (y[i] / cs) | 0)) * gw + Math.min(gw - 1, Math.max(0, (x[i] / cs) | 0));
      cellOf[i] = c;
      cellStart[c + 1]++;
    }
    for (let c = 0; c < gw * gh; c++) cellStart[c + 1] += cellStart[c];
    cellFill.set(cellStart.subarray(0, gw * gh));
    for (let i = 0; i < n; i++) cellItems[cellFill[cellOf[i]]++] = i;

    for (let i = 0; i < n; i++) {
      const a = prev[i], b = next[i];
      const R = si[i], e = EDGE * R;
      const xi = x[i], yi = y[i];
      // Springs to the two neighbours, smoothing towards their midpoint, and bending stiffness.
      const ax = x[a] - xi, ay = y[a] - yi, bx = x[b] - xi, by = y[b] - yi;
      const la = Math.sqrt(ax * ax + ay * ay) || 1e-9, lb = Math.sqrt(bx * bx + by * by) || 1e-9;
      const ka = ((la - e) / la) * K_SPRING, kb = ((lb - e) / lb) * K_SPRING;
      const a2 = prev[a], b2 = next[b];
      let fx = ax * ka + bx * kb + (ax + bx) * 0.5 * smooth - K_BEND * (x[a2] - 4 * x[a] + 6 * xi - 4 * x[b] + x[b2]);
      let fy = ay * ka + by * kb + (ay + by) * 0.5 * smooth - K_BEND * (y[a2] - 4 * y[a] + 6 * yi - 4 * y[b] + y[b2]);
      // Push away from other parts of the line.
      const cx = (xi / cs) | 0, cy = (yi / cs) | 0;
      const reach = Math.ceil((R + reachSpacing[cellAt(xi, yi)]) / 2 / cs);
      for (let gy = Math.max(0, cy - reach); gy <= Math.min(gh - 1, cy + reach); gy++) {
        for (let gx = Math.max(0, cx - reach); gx <= Math.min(gw - 1, cx + reach); gx++) {
          const c = gy * gw + gx;
          for (let k = cellStart[c]; k < cellStart[c + 1]; k++) {
            const j = cellItems[k];
            if (j === i || j === a || j === b) continue;
            const rx = xi - x[j], ry = yi - y[j];
            const Rij = (R + si[j]) * 0.5;
            const d2 = rx * rx + ry * ry;
            if (d2 >= Rij * Rij) continue;
            const d = Math.sqrt(d2) || 1e-9;
            const k2 = ((Rij - d) / d) * K_REPEL;
            fx += rx * k2;
            fy += ry * k2;
          }
        }
      }
      // The border pushes back.
      if (xi < margin) fx += (margin - xi) * 0.5;
      else if (xi > W - margin) fx -= (xi - (W - margin)) * 0.5;
      if (yi < margin) fy += (margin - yi) * 0.5;
      else if (yi > H - margin) fy -= (yi - (H - margin)) * 0.5;
      const f = Math.sqrt(fx * fx + fy * fy), most = e * STEP_CAP;
      const k3 = f > most ? most / f : 1;
      dx[i] = fx * k3;
      dy[i] = fy * k3;
    }
    for (let i = 0; i < n; i++) {
      x[i] += dx[i];
      y[i] += dy[i];
    }

    // Split stretched edges, so the points stay evenly spaced along the line.
    const n0 = n;
    for (let i = 0; i < n0 && n < cap - 1; i++) {
      const j = next[i];
      const e = EDGE * si[i];
      if ((x[j] - x[i]) ** 2 + (y[j] - y[i]) ** 2 > (1.6 * e) ** 2) {
        const k = n++;
        x[k] = (x[i] + x[j]) / 2;
        y[k] = (y[i] + y[j]) / 2;
        next[k] = j;
        prev[k] = i;
        next[i] = k;
        prev[j] = k;
      }
    }
    if (it % 10 === 9) compact();
    if (progress && it % PROGRESS_EVERY === PROGRESS_EVERY - 1 && it < RELAX_STEPS - 1) progress(picture());
  }
  return picture();
}
