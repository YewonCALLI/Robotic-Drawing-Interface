'use client';
/**
 * Shards mode (no photo): the field broken into triangles or polygons with a gap between them,
 * each filled with parallel lines at its own angle and spacing (some gently bent). With several
 * colours, every piece takes one at random. Pattern in ./shards-lines.ts.
 */
import { useMemo, useState } from 'react';
import { MARKERS, type Layer } from '@/lib/pattern';
import { MAX_POINTS } from '@/lib/photo';
import { Button } from '../../Button';
import { MarkerPicker } from '../../MarkerPicker';
import { PhotoCanvas } from '../../PhotoCanvas';
import { SectionHead } from '../../SectionHead';
import type { ModeContext, ModeModule, ModeView } from '../types';
import { DEFAULT_SHARDS, SHARD_SHAPES, shards, type ShardSettings, type ShardShape } from './shards-lines';
import { Slider } from './shared';

/** Colours 2–4 start as Red, Blue, Gold (indexes into MARKERS). */
const DEFAULT_EXTRA = [4, 5, 1];

function useShardsMode({ marker, setMarker }: ModeContext): ModeView {
  const [s, setS] = useState<ShardSettings>(DEFAULT_SHARDS);
  const set = (patch: Partial<ShardSettings>) => setS((v) => ({ ...v, ...patch }));
  const [width, setWidth] = useState(200);
  const [height, setHeight] = useState(100);
  const [count, setCount] = useState(1);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [editing, setEditing] = useState(0);
  const aspect = width / height;

  const result = useMemo(() => shards(s, aspect, count), [s, aspect, count]);
  const colors = Array.from({ length: count }, (_, k) => (k === 0 ? marker : picked[k] ?? DEFAULT_EXTRA[k - 1]));
  const layers: Layer[] = result.layers
    .map((strokes, k) => ({ marker: colors[k], strokes }))
    .filter((l) => l.strokes.length);
  const tooMany = result.points > MAX_POINTS;

  function pickColor(m: number) {
    // Colour 1 is the studio's shared marker, like the other modes.
    if (editing === 0) setMarker(m);
    else setPicked((p) => ({ ...p, [editing]: m }));
  }
  function setColorCount(n: number) {
    setCount(n);
    if (editing >= n) setEditing(0);
  }

  const main = (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        <label className="flex items-center gap-1.5">
          Shape
          <select
            value={s.shape}
            onChange={(e) => set({ shape: e.target.value as ShardShape })}
            className="h-8 rounded-md border border-ink bg-white px-2 text-ui"
          >
            {SHARD_SHAPES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <Slider id="sh-w" label="Width %" min={30} max={300} step={5} value={width} onChange={setWidth} />
        <Slider id="sh-h" label="Height %" min={30} max={300} step={5} value={height} onChange={setHeight} />
        <Slider id="sh-n" label="Pieces" min={4} max={200} value={s.pieces} onChange={(pieces) => set({ pieces })} />
        <Slider id="sh-irr" label="Irregular" min={0} max={1} step={0.05} value={s.irregular} onChange={(irregular) => set({ irregular })} />
        {s.shape === 'triangles' && (
          <Slider id="sh-q" label="4-sided" min={0} max={1} step={0.05} value={s.quads} onChange={(quads) => set({ quads })} />
        )}
        <Slider id="sh-gap" label="Gap" min={0} max={5} step={0.1} value={s.gap} onChange={(gap) => set({ gap })} />
        <Button onClick={() => set({ seed: s.seed + 1 })}>Shuffle</Button>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        <Slider id="sh-min" label="Line gap min" min={0.5} max={6} step={0.1} value={s.minGap} onChange={(minGap) => set({ minGap, maxGap: Math.max(minGap, s.maxGap) })} />
        <Slider id="sh-max" label="Line gap max" min={0.5} max={6} step={0.1} value={s.maxGap} onChange={(maxGap) => set({ maxGap, minGap: Math.min(maxGap, s.minGap) })} />
        <Slider id="sh-bend" label="Bend" min={0} max={1} step={0.05} value={s.bend} onChange={(bend) => set({ bend })} />
        <Slider id="sh-empty" label="Empty" min={0} max={0.6} step={0.05} value={s.empty} onChange={(empty) => set({ empty })} />
        <Slider id="sh-short" label="Shortest line" min={0.5} max={6} step={0.1} value={s.minLine} onChange={(minLine) => set({ minLine })} />
        <Slider id="sh-colors" label="Colors" min={1} max={4} value={count} onChange={setColorCount} />
      </div>
      {count > 1 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink" role="group" aria-label="Colour being changed">
          {colors.map((c, k) => (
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
      )}
      <MarkerPicker active={colors[editing] ?? marker} onPick={pickColor} />
      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="relative bg-white outline outline-ink" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
          {layers.map((l, k) => (
            <div key={k} className="absolute inset-0">
              <PhotoCanvas layer={l} cols={160} />
            </div>
          ))}
        </div>
      </div>
      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${tooMany ? 'text-accent' : 'text-sub'}`}>
        {`${result.pieces} pieces · ${layers.reduce((n, l) => n + l.strokes.length, 0).toLocaleString()} lines · ${result.points.toLocaleString()} points${tooMany ? ' — too many, use fewer pieces, wider line gaps or less bend' : ''}`}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Shards" />
      <div className="p-3 text-note text-sub wide:border-b wide:border-rule-soft">
        Broken into triangles or polygons, each filled with lines at its own angle. Shuffle for a new layout.
      </div>
    </>
  );

  function payload() {
    if (!layers.length) return 'Nothing to draw. Lower Empty or Shortest line.';
    if (tooMany) {
      return `Too detailed to send (${result.points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Use fewer pieces, wider line gaps or less Bend.`;
    }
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

export const shardsMode: ModeModule = {
  tabs: [{ id: 'shards', label: 'Shards' }],
  use: useShardsMode,
};
