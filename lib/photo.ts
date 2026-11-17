import { glyphFor, type GlyphSet } from './glyphs';
import type { Layer } from './pattern';

/** bridge.py rejects patterns above this. */
export const MAX_POINTS = 30000;
/** Empty margin inside each cell so neighbouring glyphs don't touch. */
const CELL_MARGIN = 0.12;
/** Supersampling per cell when measuring brightness, so small details average instead of aliasing. */
const SAMPLES = 4;

/** ASCII only: `outline` traces edges and writes 0/1/7; `ramp` fills every cell from the brightness ramp. */
export type AsciiStyle = 'outline' | 'ramp';
export type PhotoSettings = {
  columns: number;
  contrast: number;
  brightness: number;
  /** Edge sharpening (unsharp mask amount) so features like eyes survive the coarse grid. */
  detail: number;
  invert: boolean;
  style: AsciiStyle;
};
export const DEFAULT_PHOTO_SETTINGS: PhotoSettings = {
  columns: 40, contrast: 1.3, brightness: 0, detail: 0.8, invert: false, style: 'outline',
};

/** `alpha` is how much of each cell the photo covers (0 for margins and removed backgrounds). */
export type Grid = { cols: number; rows: number; luminance: Float32Array; alpha: Float32Array };

/** Square cells: a photo with aspect (width/height) gets this many rows. */
export const rowsFor = (columns: number, aspect: number) => Math.max(1, Math.round(columns / aspect));

export const aspectOf = (image: HTMLImageElement | HTMLCanvasElement) =>
  image instanceof HTMLImageElement ? image.naturalWidth / image.naturalHeight : image.width / image.height;

/** Centre-crop the photo to the field's aspect and measure the average luminance (0–1) of each cell. */
/**
 * Split the whole photo (its own aspect, nothing cropped) into square cells and measure each cell's
 * average luminance (0–1) and coverage. Transparent pixels, such as a removed background, count as
 * white and lower the coverage, so those cells stay empty.
 */
export function measure(image: HTMLImageElement | HTMLCanvasElement, columns: number): Grid {
  const cols = columns;
  const rows = rowsFor(columns, aspectOf(image));
  const canvas = document.createElement('canvas');
  canvas.width = cols * SAMPLES;
  canvas.height = rows * SAMPLES;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const luminance = new Float32Array(cols * rows);
  const alpha = new Float32Array(cols * rows);
  const share = 1 / (SAMPLES * SAMPLES);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4;
      const a = data[i + 3] / 255;
      const l = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
      const cell = Math.floor(y / SAMPLES) * cols + Math.floor(x / SAMPLES);
      luminance[cell] += (l * a + (1 - a)) * share; // composited on white
      alpha[cell] += a * share;
    }
  }
  return { cols, rows, luminance, alpha };
}

function darkness(luminance: number, { contrast, brightness, invert }: PhotoSettings) {
  const adjusted = Math.min(1, Math.max(0, (luminance - 0.5) * contrast + 0.5 + brightness));
  return invert ? adjusted : 1 - adjusted;
}

/**
 * Per-cell darkness (0 light – 1 dark) after
 *   1. auto levels: stretch the 2nd–98th percentile of the photo to the full range,
 *   2. sharpening: add `detail` × (cell − 3×3 average) so edges stand out,
 *   3. contrast, brightness and invert from the sliders.
 */
export function toneMap({ cols, rows, luminance, alpha }: Grid, settings: PhotoSettings): Float32Array {
  // Levels come from the photo itself, not from margins or a removed background.
  const covered = luminance.filter((_, i) => alpha[i] >= 0.5);
  const sorted = (covered.length > 8 ? covered : Float32Array.from(luminance)).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.98))];
  const range = hi - lo > 0.05 ? hi - lo : 1;
  const level = (i: number) => Math.min(1, Math.max(0, (luminance[i] - lo) / range));
  const out = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0, n = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || rr >= rows || cc < 0 || cc >= cols) continue;
          sum += level(rr * cols + cc);
          n++;
        }
      }
      const value = level(r * cols + c);
      const sharpened = Math.min(1, Math.max(0, value + settings.detail * (value - sum / n)));
      // Uncovered cells stay empty, even when inverted.
      out[r * cols + c] = darkness(sharpened, settings) * alpha[r * cols + c];
    }
  }
  return out;
}

/** Clamp into the 0–1 field (bridge.py rejects anything outside) and trim decimals. */
const round = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1e5) / 1e5;

export type PhotoResult = { layer: Layer | null; characters: number; strokes: number; points: number };

/** Wrap field-space polylines as one marker layer, with stroke and point counts. */
export function toResult(strokes: [number, number][][], characters: number, marker: number): PhotoResult {
  const clean = strokes.map((s) => s.map(([x, y]) => [round(x), round(y)] as [number, number]));
  const points = clean.reduce((sum, s) => sum + s.length, 0);
  return { layer: clean.length ? { marker, strokes: clean } : null, characters, strokes: clean.length, points };
}

/** Place one glyph per cell; the darker the cell, the more ink the glyph has. */
export function photoPattern(grid: Grid, settings: PhotoSettings, set: GlyphSet, marker: number): PhotoResult {
  const { cols, rows } = grid;
  const tone = toneMap(grid, settings);
  const span = 1 - 2 * CELL_MARGIN;
  const strokes: [number, number][][] = [];
  let characters = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const glyph = glyphFor(set, tone[row * cols + col]);
      if (!glyph.strokes.length) continue;
      characters++;
      for (const stroke of glyph.strokes) {
        strokes.push(stroke.map(([gx, gy]) => [(col + CELL_MARGIN + gx * span) / cols, (row + CELL_MARGIN + gy * span) / rows]));
      }
    }
  }
  return toResult(strokes, characters, marker);
}
