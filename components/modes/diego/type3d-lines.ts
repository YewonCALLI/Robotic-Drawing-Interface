/**
 * Type 3D: lines of text wrapped around a transparent shape (cylinder, sphere, cone, prism…)
 * that twists as it goes down.
 *
 * Each row is one line of text going around the cylinder. A letter at angle θ lands at
 * x = centre + radius · sin θ: letters in front are spread out and read left to right, letters
 * near the sides bunch up and overlap, and letters on the back read right to left. Every row is
 * turned a little more than the one above (Twist), so each letter traces a wave down the page —
 * that is what gives the ribbon its 3D S-shape. Output strokes are in 0–1 over the field.
 */
import type { Pt } from './hatch';
import { LINE_GLYPHS } from './lineal';

/** Glyphs without dots (see ./lineal.ts). */
const GLYPHS = LINE_GLYPHS;

export type Surface = 'surf' | 'swell' | 'ripple' | 'hill' | 'dunes' | 'saddle' | 'flag';
export type Geometry = 'cylinder' | 'sphere' | 'cone' | 'hourglass' | 'vase' | 'prism' | 'ribbon' | Surface;
/** `group` splits the Shape list: text wrapped around a solid, or lying on a 3D surface. */
export const GEOMETRIES: { id: Geometry; label: string; group: 'Wrapped' | 'Surface' }[] = [
  { id: 'surf', label: 'Surf (breaking wave)', group: 'Surface' },
  { id: 'swell', label: 'Ocean swells', group: 'Surface' },
  { id: 'ripple', label: 'Ripple (drop in water)', group: 'Surface' },
  { id: 'hill', label: 'Hill', group: 'Surface' },
  { id: 'dunes', label: 'Dunes', group: 'Surface' },
  { id: 'saddle', label: 'Saddle', group: 'Surface' },
  { id: 'flag', label: 'Flag', group: 'Surface' },
  { id: 'cylinder', label: 'Cylinder', group: 'Wrapped' },
  { id: 'sphere', label: 'Sphere', group: 'Wrapped' },
  { id: 'cone', label: 'Cone', group: 'Wrapped' },
  { id: 'hourglass', label: 'Hourglass', group: 'Wrapped' },
  { id: 'vase', label: 'Vase', group: 'Wrapped' },
  { id: 'prism', label: 'Prism (sides)', group: 'Wrapped' },
  { id: 'ribbon', label: 'Ribbon (flat strip)', group: 'Wrapped' },
];
export const isSurface = (g: Geometry) => GEOMETRIES.find((x) => x.id === g)?.group === 'Surface';

/** Radius of the round shapes at height y (0 = top, 1 = bottom), as a share of the full radius. */
function profile(g: Geometry, y: number) {
  switch (g) {
    case 'sphere': return Math.sqrt(Math.max(0, 1 - (2 * y - 1) ** 2));
    case 'cone': return 0.06 + 0.94 * y;
    case 'hourglass': return 0.2 + 0.8 * Math.abs(2 * y - 1);
    case 'vase': return 0.55 + 0.3 * Math.sin(2 * Math.PI * (1.25 * y - 0.1)) + 0.15 * y;
    default: return 1;
  }
}

/** A regular polygon's distance from its centre at angle θ (1 at the corners). */
function polygon(theta: number, sides: number) {
  const seg = (2 * Math.PI) / sides;
  const a = ((theta % seg) + seg) % seg - seg / 2;
  return Math.cos(Math.PI / sides) / Math.cos(a);
}

export type Type3DSettings = {
  text: string;
  /** The shape the text is wrapped around. */
  geometry: Geometry;
  /** Prism only: number of flat sides (3 = triangle, 4 = square…). */
  sides: number;
  /** Lines of text from top to bottom. */
  rows: number;
  /** Letter height as a share of the row height (1 = rows touch). */
  size: number;
  /** How many letters fit once around the cylinder: more = tighter letter spacing. */
  perTurn: number;
  /** How much of the way around each row's text goes (0.1–1 = all the way round). */
  coverage: number;
  /** Cylinder radius as a share of the field width (0.5 = touches both sides). */
  radius: number;
  /** Full turns of the cylinder from top to bottom: more = more S-bends. */
  twist: number;
  /** Turns the whole cylinder (0–1 = one turn). */
  phase: number;
  /** Sideways sway of the cylinder's centre (0 = straight). */
  sway: number;
  /** Draw the letters on the back of the cylinder (they read right to left). */
  showBack: boolean;
  /** Letters get narrower towards the sides, as if printed on the surface. */
  squash: boolean;
  /** Front letters bigger, back letters smaller (0 = flat). */
  perspective: number;
  /** Times each letter is traced, slightly offset (bolder with a pen). */
  weight: number;
  /** Surfaces: camera angle in degrees (0 = looking straight down, 80 = almost at water level). */
  tilt: number;
  /** Surfaces: how tall the waves / hills are. */
  height: number;
  /** Surfaces: how many waves (or rings) across the surface. */
  waves: number;
  /** Surfaces: how strong the perspective is (0 = flat, 1 = wide-angle, close up). */
  lens: number;
};

export const DEFAULT_TYPE3D: Type3DSettings = {
  text: 'fishes - ',
  geometry: 'cylinder',
  sides: 4,
  rows: 50,
  size: 1,
  perTurn: 56,
  coverage: 0.5,
  radius: 0.4,
  twist: 2,
  phase: 0,
  sway: 0,
  showBack: true,
  squash: false,
  perspective: 0,
  weight: 1,
  tilt: 60,
  height: 0.5,
  waves: 1.5,
  lens: 0.6,
};

/** Height of a surface at (u, v), both 0–1 (v = 0 near the camera, 1 far away). Roughly −1…1. */
function heightAt(g: Surface, u: number, v: number, waves: number, phase: number) {
  const TAU = 2 * Math.PI;
  switch (g) {
    case 'surf': {
      // A crest running diagonally, steep on the side facing the camera, long slope behind,
      // on top of a gentle swell.
      const d = v - (0.75 - 0.45 * u) - phase * 0.5;
      const crest = d < 0 ? Math.exp(-((d / 0.07) ** 2)) : Math.exp(-((d / 0.3) ** 2));
      return 1.6 * crest + 0.25 * Math.sin(TAU * (waves * v + phase));
    }
    case 'swell':
      return Math.sin(TAU * (waves * v + phase)) * (0.8 + 0.2 * Math.sin(TAU * u));
    case 'ripple': {
      const r = Math.hypot(u - 0.5, v - 0.5);
      return Math.cos(TAU * (waves * 2 * r - phase)) * Math.exp(-r * 2.5);
    }
    case 'hill':
      return 1.6 * Math.exp(-(((u - 0.5) ** 2 + (v - 0.5 - phase * 0.3) ** 2) / 0.05)) - 0.3;
    case 'dunes':
      return 0.6 * Math.sin(TAU * (waves * (u + v) + phase)) + 0.4 * Math.sin(TAU * (waves * 0.7 * (u - v) + phase * 2));
    case 'saddle':
      return 3 * ((u - 0.5) ** 2 - (v - 0.5) ** 2);
    case 'flag':
      return Math.sin(TAU * (waves * u - phase)) * (0.3 + u);
  }
}

/**
 * Text lying on a 3D surface seen through a camera: rows of text run left to right across a
 * sheet whose height follows `heightAt`. Every point of every letter is placed on the sheet and
 * projected with perspective, so letters shrink into the distance and bend over the waves.
 * The result is framed to fill the field.
 */
function surfaceText(s: Type3DSettings, aspect: number, chars: string[], offsets: Pt[]) {
  const geo = s.geometry as Surface;
  const cols = Math.max(4, Math.round(s.perTurn));
  const rows = s.rows;
  // World: x across (−1…1), z into the distance, y up. Rows a bit deeper than letters are wide.
  const cellW = 2 / cols;
  const depth = rows * cellW * 1.8;
  const amp = s.height * 0.6;
  const tilt = (s.tilt * Math.PI) / 180;
  // Camera distance: lens 1 = close (strong perspective), 0 = far away (almost flat).
  const dist = 1.5 + (1 - s.lens) ** 2 * 30;
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);

  // The camera looks at the middle of the sheet from above and in front, tilted by `tilt`.
  const project = (u: number, v: number): Pt | null => {
    const x = (u - 0.5) * 2;
    const z = (v - 0.5) * depth;
    const y = amp * heightAt(geo, u, v, s.waves, s.phase);
    // Pitch the world around x so the camera's view axis is z.
    const yc = y * sinT + z * cosT;
    const zc = -y * cosT + z * sinT + dist;
    if (zc < 0.05) return null;
    return [x / zc, -yc / zc];
  };

  const raw: Pt[][] = [];
  for (let r = 0; r < rows; r++) {
    // Row 0 is the far row (top of the picture).
    const vc = 1 - (r + 0.5) / rows;
    for (let k = 0; k < cols; k++) {
      // Each row starts a few letters later, so the text runs on diagonally like a printed sheet.
      const glyph = GLYPHS.get(chars[(r * 3 + k) % chars.length]);
      if (!glyph?.length) continue;
      for (const [ox, oy] of offsets) {
        for (const st of glyph) {
          const line: Pt[] = [];
          for (const [gx, gy] of st) {
            const p = project((k + gx) / cols + ox * 4, vc + ((0.5 - gy) * s.size) / rows + oy * 4);
            if (p) line.push(p);
          }
          if (line.length > 1) raw.push(line);
        }
      }
    }
  }

  // Frame: fit everything into the field, keeping proportions, with a small margin.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const st of raw) {
    for (const [x, y] of st) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  const m = 0.03;
  const scale = Math.min((aspect * (1 - 2 * m)) / (x1 - x0 || 1), (1 - 2 * m) / (y1 - y0 || 1));
  const offX = (aspect - (x1 - x0) * scale) / 2, offY = (1 - (y1 - y0) * scale) / 2;
  const strokes = raw.map((st) => st.map(([x, y]): Pt => [(offX + (x - x0) * scale) / aspect, offY + (y - y0) * scale]));
  return { strokes, points: strokes.reduce((n, st) => n + st.length, 0) };
}

/** `aspect` = field width / height, so letters keep their shape on a non-square field. */
export function type3d(s: Type3DSettings, aspect: number) {
  const chars = [...(s.text || ' ')];
  const rowH = 1 / s.rows;
  const letterH = rowH * s.size;
  const strokes: Pt[][] = [];
  const count = Math.max(1, Math.round(s.perTurn * s.coverage)); // letters per row on the ribbon
  const nudge = 0.0015;
  const offsets: Pt[] = Array.from({ length: Math.max(1, Math.round(s.weight)) }, (_, k) =>
    k === 0 ? [0, 0] : [nudge * Math.cos(k * 2.4) * Math.ceil(k / 3), nudge * Math.sin(k * 2.4) * Math.ceil(k / 3)]);
  if (isSurface(s.geometry)) return surfaceText(s, aspect, chars, offsets);

  /** Draw one letter centred at (cx, y). */
  const letter = (ch: string, cx: number, y: number, depth: number, squash: number) => {
    const glyph = GLYPHS.get(ch);
    if (!glyph?.length) return;
    const scale = 1 + s.perspective * depth;
    const h = letterH * scale;
    const w = (h / aspect) * (s.squash ? Math.max(0.12, squash) : 1);
    for (const [ox, oy] of offsets) {
      for (const st of glyph) {
        strokes.push(st.map(([gx, gy]): Pt => [
          Math.min(1, Math.max(0, cx + (gx - 0.5) * w + ox)),
          Math.min(1, Math.max(0, y + (gy - 0.5) * h + oy)),
        ]));
      }
    }
  };

  for (let r = 0; r < s.rows; r++) {
    const y = (r + 0.5) * rowH;
    const turn = 2 * Math.PI * (s.twist * y + s.phase);
    const centre = 0.5 + s.sway * 0.25 * Math.sin(2 * Math.PI * y);

    if (s.geometry === 'ribbon') {
      // A flat strip turning around its middle: letters keep their spacing along the strip,
      // the strip narrows as it turns edge-on and reads backwards when it shows its back.
      const facing = Math.cos(turn);
      if (facing < 0 && !s.showBack) continue;
      const step = (2 * s.radius) / count; // the strip spans the full width set by Radius
      for (let k = 0; k < count; k++) {
        const u = (k - (count - 1) / 2) * step;
        letter(chars[k % chars.length], centre + u * facing, y, Math.sin(turn) * (u / (s.radius || 1)), Math.abs(facing));
      }
      continue;
    }

    // Round shapes: the radius changes with height. Fewer letters where it's narrow, so the
    // spacing stays even instead of piling up at a cone's tip or a sphere's poles.
    const p = profile(s.geometry, y);
    const radius = s.radius * p;
    const perTurn = Math.max(3, Math.round(s.perTurn * p));
    const n = Math.max(1, Math.round(perTurn * s.coverage));
    for (let k = 0; k < n; k++) {
      // Centre the text on the front: the middle letter sits at θ = turn.
      const theta = turn + (2 * Math.PI * (k - (n - 1) / 2)) / perTurn;
      const depth = Math.cos(theta); // 1 = facing you, -1 = straight behind
      if (depth < 0 && !s.showBack) continue;
      // A prism's flat sides: the outline is a polygon that turns with the row.
      const reach = s.geometry === 'prism' ? polygon(theta - turn, Math.max(3, Math.round(s.sides))) : 1;
      letter(chars[k % chars.length], centre + radius * reach * Math.sin(theta), y, depth, Math.abs(depth));
    }
  }
  return { strokes, points: strokes.reduce((n, st) => n + st.length, 0) };
}
