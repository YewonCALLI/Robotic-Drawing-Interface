'use client';
/**
 * Maze Text mode (no photo): wavy lines that get denser on your text, so the words show up as
 * dense bundles of lines. Either ONE continuous line that fills the field and runs along the
 * letters (./maze-grow.ts), or a maze of separate lines (./maze-lines.ts). Fill makes the
 * letters dense, Outline a dense band along their edges. Both run in ./maze.worker.ts so the page
 * doesn't freeze; the line shows up while it is still settling.
 */
import { useEffect, useRef, useState } from 'react';
import { MARKERS, type Layer } from '@/lib/pattern';
import { MAX_POINTS } from '@/lib/photo';
import { Button } from '../../Button';
import { MarkerPicker } from '../../MarkerPicker';
import { PhotoCanvas } from '../../PhotoCanvas';
import { SectionHead } from '../../SectionHead';
import type { ModeContext, ModeModule, ModeView } from '../types';
import {
  DEFAULT_MAZE,
  gridSize,
  MAZE_METHODS,
  MAZE_STYLES,
  type Mask,
  type MazeMethod,
  type MazeResult,
  type MazeSettings,
  type MazeStyle,
} from './maze-lines';
import type { MazeJob, MazeReply } from './maze.worker';
import { Slider, Toggle } from './shared';

const FONTS = [
  { id: 'sans', label: 'Sans', css: 'Arial, Helvetica, sans-serif' },
  { id: 'heavy', label: 'Heavy', css: '"Arial Black", Impact, sans-serif' },
  { id: 'serif', label: 'Serif', css: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'Mono', css: '"Courier New", Courier, monospace' },
  { id: 'script', label: 'Script', css: '"Brush Script MT", "Segoe Script", cursive' },
] as const;
type FontId = (typeof FONTS)[number]['id'];

type TextStyle = {
  /** One or more lines (Enter starts a new line). */
  text: string;
  font: FontId;
  bold: boolean;
  /** Height of the text block as a share of the field height (it shrinks if it's too wide). */
  size: number;
};
/** Colours 2–4 start as Red, Blue, Gold (indexes into MARKERS), like Shards. */
const DEFAULT_EXTRA = [4, 5, 1];

type Pt = [number, number];

/**
 * Cuts one closed line into `n` continuous lines of equal length, starting `shift` (0–1) of the
 * way round, so each colour draws one unbroken stretch of it.
 */
function splitLoop(loop: Pt[], n: number, shift: number): Pt[][] {
  const m = loop.length - 1; // the last point repeats the first
  if (n <= 1 || m < 2) return [loop];
  const cum = new Float64Array(m + 1);
  for (let j = 1; j <= m; j++) cum[j] = cum[j - 1] + Math.hypot(loop[j][0] - loop[j - 1][0], loop[j][1] - loop[j - 1][1]);
  const L = cum[m];
  if (!(L > 0)) return [loop];
  // Arc length and point of index j on two laps of the loop (j in 0..2m).
  const arc = (j: number) => (j <= m ? cum[j] : L + cum[j - m]);
  const pt = (j: number) => loop[j % m];
  const at = (s: number, j: number): Pt => {
    const a = pt(j - 1), b = pt(j), len = arc(j) - arc(j - 1), t = len > 0 ? (s - arc(j - 1)) / len : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const parts: Pt[][] = [];
  let j = 1;
  let a = (((shift % 1) + 1) % 1) * L;
  while (arc(j) < a) j++;
  for (let k = 0; k < n; k++) {
    const b = a + L / n;
    const part: Pt[] = [at(a, j)];
    while (j < 2 * m && arc(j) < b) part.push(pt(j++));
    part.push(at(b, j));
    parts.push(part);
    a = b;
  }
  return parts;
}

const DEFAULT_TEXT: TextStyle = { text: 'LOVE', font: 'sans', bold: true, size: 0.36 };

/** Draws the text centred on a `cols × rows` canvas and reads it back: 1 inside the letters, 0 outside. */
function textMask({ text, font, bold, size }: TextStyle, cols: number, rows: number): Mask {
  const data = new Float32Array(cols * rows);
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !lines.length) return { cols, rows, data };
  const family = FONTS.find((f) => f.id === font)?.css ?? FONTS[0].css;
  const fontAt = (px: number) => `${bold ? 'bold ' : ''}${px}px ${family}`;

  // Measure at a reference size, then scale so the block is `size` tall and fits the width.
  const REF = 100;
  ctx.font = fontAt(REF);
  const boxes = lines.map((l) => ctx.measureText(l));
  const lineH = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxAscent + m.actualBoundingBoxDescent));
  const pitch = lineH * 1.25;
  const blockH = lineH + pitch * (lines.length - 1);
  const blockW = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight));
  const k = Math.min((size * rows) / blockH, (0.92 * cols) / blockW);

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, cols, rows);
  ctx.fillStyle = '#fff';
  ctx.font = fontAt(REF * k);
  const top = (rows - blockH * k) / 2;
  lines.forEach((line, i) => {
    const m = ctx.measureText(line);
    const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    // Each line's ink is centred in its own slot, so caps and descenders sit evenly.
    const baseline = top + i * pitch * k + (lineH * k - h) / 2 + m.actualBoundingBoxAscent;
    ctx.fillText(line, (cols - w) / 2 + m.actualBoundingBoxLeft, baseline);
  });
  const px = ctx.getImageData(0, 0, cols, rows).data;
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4] / 255;
  return { cols, rows, data };
}

function useMazeMode({ active, marker, setMarker }: ModeContext): ModeView {
  const [m, setM] = useState<MazeSettings>(DEFAULT_MAZE);
  const [t, setT] = useState<TextStyle>(DEFAULT_TEXT);
  const [width, setWidth] = useState(100);
  const [count, setCount] = useState(1);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [editing, setEditing] = useState(0);
  /** Where along the line the colours change (0–1 of the way round). */
  const [shift, setShift] = useState(0);
  const [height, setHeight] = useState(60);
  const set = (patch: Partial<MazeSettings>) => setM((v) => ({ ...v, ...patch }));
  const setText = (patch: Partial<TextStyle>) => setT((v) => ({ ...v, ...patch }));
  const aspect = width / height;

  const [result, setResult] = useState<MazeResult | null>(null);
  const [busy, setBusy] = useState(false);
  /** The picture shown belongs to the current settings (false while waiting for the first one). */
  const [fresh, setFresh] = useState(false);
  const [error, setError] = useState('');
  const worker = useRef<Worker | null>(null);
  /** Id of the job the worker is on (0 = idle). */
  const running = useRef(0);
  const nextId = useRef(0);
  /** Settings of the last job sent, so reopening the tab doesn't redo the same work. */
  const lastKey = useRef('');
  const open = active !== null;

  useEffect(() => () => worker.current?.terminate(), []);

  // Recompute (in the worker) a moment after the settings stop changing, only while this tab is open.
  useEffect(() => {
    if (!open) return;
    const key = JSON.stringify([m, t, aspect]);
    if (key === lastKey.current) {
      setBusy(running.current !== 0);
      return;
    }
    setBusy(true);
    setFresh(false);
    const timer = window.setTimeout(() => {
      lastKey.current = key;
      const { cols, rows } = gridSize(m, aspect);
      const mask = textMask(t, cols, rows);
      // A job still running is out of date: stop it instead of waiting for it.
      if (running.current && worker.current) {
        worker.current.terminate();
        worker.current = null;
      }
      if (!worker.current) {
        const w = new Worker(new URL('./maze.worker.ts', import.meta.url));
        w.onmessage = (e: MessageEvent<MazeReply>) => {
          const { id, strokes, points, done } = e.data;
          if (id !== running.current) return;
          setResult({ strokes, points });
          setFresh(true);
          if (done) {
            running.current = 0;
            setBusy(false);
          }
        };
        w.onerror = () => {
          running.current = 0;
          lastKey.current = '';
          setBusy(false);
          setError('The maze could not be computed. Change a setting to try again.');
        };
        worker.current = w;
      }
      const id = ++nextId.current;
      running.current = id;
      setError('');
      const job: MazeJob = { id, mask, settings: m };
      worker.current.postMessage(job, [mask.data.buffer]);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [open, m, t, aspect]);

  const line = m.method === 'line';
  const colors = Array.from({ length: count }, (_, k) => (k === 0 ? marker : picked[k] ?? DEFAULT_EXTRA[k - 1]));
  const groups: Pt[][][] = colors.map(() => []);
  if (result) {
    if (line && result.strokes.length === 1) splitLoop(result.strokes[0], count, shift).forEach((p, k) => groups[k].push(p));
    // Separate lines: each one takes a colour at random (the same one every time for these settings).
    else result.strokes.forEach((st, i) => groups[(Math.imul(i + 1 + m.seed * 7919, 2654435761) >>> 16) % count].push(st));
  }
  const layers: Layer[] = groups.map((strokes, k) => ({ marker: colors[k], strokes })).filter((l) => l.strokes.length);
  function pickColor(c: number) {
    // Colour 1 is the studio's shared marker, like the other modes.
    if (editing === 0) setMarker(c);
    else setPicked((p) => ({ ...p, [editing]: c }));
  }
  function setColorCount(n: number) {
    setCount(n);
    if (editing >= n) setEditing(0);
  }
  const tooMany = result ? result.points > MAX_POINTS : false;
  const growing = busy && fresh;

  const main = (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        <label className="flex items-center gap-1.5">
          Text
          <textarea
            value={t.text}
            rows={2}
            maxLength={120}
            onChange={(e) => setText({ text: e.target.value })}
            title="Enter starts a new line"
            className="w-40 resize-none rounded-md border border-ink bg-white px-2 py-1 text-ui leading-tight"
          />
        </label>
        <label className="flex items-center gap-1.5">
          Font
          <select
            value={t.font}
            onChange={(e) => setText({ font: e.target.value as FontId })}
            className="h-8 rounded-md border border-ink bg-white px-2 text-ui"
          >
            {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </label>
        <Toggle label="Bold" on={t.bold} set={(bold) => setText({ bold })} />
        <Slider id="m-size" label="Text size" min={0.1} max={0.95} step={0.05} value={t.size} onChange={(size) => setText({ size })} />
        <Slider id="m-w" label="Width %" min={30} max={300} step={5} value={width} onChange={setWidth} />
        <Slider id="m-h" label="Height %" min={30} max={300} step={5} value={height} onChange={setHeight} />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        <label className="flex items-center gap-1.5">
          Line
          <select
            value={m.method}
            onChange={(e) => set({ method: e.target.value as MazeMethod })}
            className="h-8 rounded-md border border-ink bg-white px-2 text-ui"
          >
            {MAZE_METHODS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5">
          Style
          <select
            value={m.style}
            onChange={(e) => set({ style: e.target.value as MazeStyle })}
            className="h-8 rounded-md border border-ink bg-white px-2 text-ui"
          >
            {MAZE_STYLES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <Slider id="m-lines" label="Lines" min={10} max={90} value={m.lines} onChange={(lines) => set({ lines })} />
        <Slider id="m-contrast" label="Text density" min={1} max={5} step={0.1} value={m.contrast} onChange={(contrast) => set({ contrast })} />
        <Slider id="m-align" label="Follow letters" min={0} max={1} step={0.05} value={m.align} onChange={(align) => set({ align })} />
        {m.style !== 'outline' && (
          <Slider id="m-soft" label="Soften" min={0.2} max={3} step={0.1} value={m.soften} onChange={(soften) => set({ soften })} />
        )}
        {m.style !== 'fill' && (
          <Slider id="m-band" label="Band" min={0.3} max={3} step={0.1} value={m.band} onChange={(band) => set({ band })} />
        )}
        {line ? (
          <Slider id="m-smooth" label="Smooth" min={0.1} max={0.9} step={0.05} value={m.smooth} onChange={(smooth) => set({ smooth })} />
        ) : (
          <>
            <Slider id="m-steps" label="Steps" min={10} max={80} value={m.steps} onChange={(steps) => set({ steps })} />
            <Slider id="m-min" label="Min length" min={0} max={5} step={0.1} value={m.minLength} onChange={(minLength) => set({ minLength })} />
          </>
        )}
        <Button onClick={() => set({ seed: m.seed + 1 })}>Shuffle</Button>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        <Slider id="m-colors" label="Colors" min={1} max={4} value={count} onChange={setColorCount} />
        {count > 1 && line && (
          <Slider id="m-shift" label="Color start" min={0} max={1} step={0.01} value={shift} onChange={setShift} />
        )}
        {count > 1 &&
          colors.map((c, k) => (
            <Button key={k} filled={editing === k} onClick={() => setEditing(k)} aria-pressed={editing === k}>
              <span
                className="mr-1.5 inline-block size-3 rounded-full border"
                style={{ background: MARKERS[c].color, borderColor: MARKERS[c].outline ?? MARKERS[c].color }}
                aria-hidden="true"
              />
              Color {k + 1}
            </Button>
          ))}
      </div>
      <MarkerPicker active={colors[editing] ?? marker} onPick={pickColor} />
      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div
          className={`relative bg-white outline outline-ink transition-opacity ${busy && !fresh ? 'opacity-50' : ''}`}
          style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}
        >
          {layers.length ? (
            layers.map((l, k) => (
              <div key={k} className="absolute inset-0">
                <PhotoCanvas layer={l} cols={200} />
              </div>
            ))
          ) : (
            <div className="flex size-full items-center justify-center p-4 text-center text-ui text-ink">
              {busy || !result ? 'Growing…' : 'No lines. Lower Min length.'}
            </div>
          )}
        </div>
      </div>
      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${error || tooMany ? 'text-accent' : 'text-sub'}`}>
        {error ||
          (growing && result
            ? `Growing… ${result.points.toLocaleString()} points so far`
            : busy
              ? 'Growing…'
              : result
                ? `${line ? (count > 1 ? `${count} continuous lines` : 'One continuous line') : `${result.strokes.length.toLocaleString()} lines`} · ${result.points.toLocaleString()} points${tooMany ? ' — too many, use fewer Lines or less Text density' : ''}`
                : 'Type a word: the lines get denser on the letters.')}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Maze Text" />
      <div className="p-3 text-note text-sub wide:border-b wide:border-rule-soft">
        Wavy lines that get denser on your text, so the words appear in the pattern. One continuous line draws the whole
        field as a single closed line that runs along the letters (it takes a few seconds); Separate lines makes a maze
        instead. Text density sets how tightly the lines bunch up on the letters. With 2–4 Colors the line is cut into that
        many continuous lines, one per marker; Color start moves where they meet. Shuffle for a new one.
      </div>
    </>
  );

  function payload() {
    if (busy) return 'Still growing. Try again when it has finished.';
    if (!layers.length) return 'Nothing to draw yet. Type some text or change the settings.';
    if (tooMany) {
      return `Too detailed to send (${result!.points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Use fewer Lines or less Text density.`;
    }
    // One layer per marker: lines that share a colour are sent together.
    const byMarker = new Map<number, Layer>();
    for (const l of layers) {
      const same = byMarker.get(l.marker);
      if (same) same.strokes.push(...l.strokes);
      else byMarker.set(l.marker, { marker: l.marker, strokes: [...l.strokes] });
    }
    return { layers: [...byMarker.values()], aspect };
  }

  return { main, side, payload };
}

export const mazeMode: ModeModule = {
  tabs: [{ id: 'maze', label: 'Maze Text' }],
  use: useMazeMode,
};
