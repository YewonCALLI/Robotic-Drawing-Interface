import type { Preset } from './patterns';
import type { Cell, ToneSettings } from './composition';
import { BACKGROUND_ID, unpackMask, type Layer, type SamPoint } from './layers';

export type Mode = 'grid' | 'layers';

export type SavedLayer = { id: string; name: string; preset: string; rotation: number; mask: string | null; points: SamPoint[] };

export type ProjectFile = {
  version: 1;
  library: Preset[];
  cells: Cell[];
  cols: number;
  rows: number;
  seed: number;
  imageURL: string;
  imageName: string;
  aspect: number;
  mode?: Mode;
  tiles?: number;
  /** Source canvas size the masks were made at. */
  maskWidth?: number;
  maskHeight?: number;
  layers?: SavedLayer[];
} & ToneSettings;

export type ParsedProject = Omit<ProjectFile, 'layers'> & { mode: Mode; tiles: number; layers: Layer[] | null };

export function download(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}

export function downloadJSON(value: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  Math.max(min, Math.min(max, Number(v) || fallback));

const isPoint = (q: unknown) =>
  Array.isArray(q) && q.length === 2 && q.every((n) => typeof n === 'number' && Number.isFinite(n));

const isValidLines = (lines: unknown) =>
  Array.isArray(lines) &&
  lines.length <= 2000 &&
  lines.every((l) => Array.isArray(l) && l.length <= 10000 && l.every(isPoint));

/** Validates an uploaded project JSON. Throws on anything malformed. */
export function parseProject(raw: unknown): ParsedProject {
  const p = raw as Record<string, unknown>;
  const cols = p.cols as number;
  const rows = p.rows as number;
  if (
    p.version !== 1 ||
    !Array.isArray(p.library) ||
    !Array.isArray(p.cells) ||
    !Number.isInteger(cols) || !Number.isInteger(rows) ||
    cols < 1 || cols > 8 || rows < 1 || rows > 8 ||
    p.cells.length !== cols * rows
  ) throw new Error('Invalid project');

  const library = p.library as Preset[];
  for (const a of library) {
    if (typeof a.id !== 'string' || typeof a.code !== 'string' || typeof a.name !== 'string') throw new Error('Invalid preset');
    if (a.lines && !isValidLines(a.lines)) throw new Error('Invalid preset lines');
  }
  const cells = p.cells as Cell[];
  if (cells.some((c) => !library.some((a) => a.id === c.preset) || !Number.isFinite(c.rotation))) throw new Error('Invalid cells');

  const imageURL = typeof p.imageURL === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(p.imageURL) ? p.imageURL : '';

  const mode: Mode = p.mode === 'layers' ? 'layers' : 'grid';
  const maskWidth = Number(p.maskWidth) || 0;
  const maskHeight = Number(p.maskHeight) || 0;
  let layers: Layer[] | null = null;
  if (Array.isArray(p.layers) && maskWidth > 0 && maskHeight > 0 && maskWidth * maskHeight <= 4_000_000) {
    const size = maskWidth * maskHeight;
    layers = (p.layers as SavedLayer[]).map((l, i) => {
      if (typeof l.name !== 'string' || typeof l.preset !== 'string' || !Number.isFinite(l.rotation)) throw new Error('Invalid layer');
      if (l.preset && !library.some((a) => a.id === l.preset)) throw new Error('Unknown layer preset');
      const isBackground = i === 0;
      return {
        id: isBackground ? BACKGROUND_ID : String(l.id || crypto.randomUUID()),
        name: l.name,
        preset: l.preset,
        rotation: l.rotation,
        mask: isBackground || typeof l.mask !== 'string' ? null : unpackMask(l.mask, size),
        points: Array.isArray(l.points) ? l.points.filter((q) => Number.isFinite(q.x) && Number.isFinite(q.y)).map((q) => ({ x: q.x, y: q.y, label: q.label ? 1 : 0 })) : [],
      };
    });
  }

  return {
    version: 1,
    mode,
    tiles: clamp(p.tiles, 1, 16, 4),
    maskWidth,
    maskHeight,
    layers,
    library,
    cells,
    cols,
    rows,
    spacing: clamp(p.spacing, 3, 22, 8),
    weight: clamp(p.weight, 0.5, 3, 1.2),
    threshold: clamp(p.threshold, 50, 255, 235),
    contrast: clamp(p.contrast, 0.3, 3, 1),
    imageOpacity: clamp(p.imageOpacity, 0, 100, 0),
    seed: Number(p.seed) || 1,
    imageURL,
    imageName: imageURL ? String(p.imageName || 'Imported image') : 'Still life / demo',
    aspect: 1,
  };
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
