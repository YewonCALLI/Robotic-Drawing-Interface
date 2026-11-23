'use client';
/**
 * Grid mode (no photo), like a type grid tool: a grid whose columns and rows stretch and squash
 * in waves, with random variation. Each cell holds one letter of your text (or a shape),
 * stretched to fill it. Width / Height set the overall
 * proportions. Pattern in ./grid-warp.ts.
 */
import { useMemo, useState } from 'react';
import type { Layer } from '@/lib/pattern';
import { MAX_POINTS } from '@/lib/photo';
import { Button } from '../../Button';
import { MarkerPicker } from '../../MarkerPicker';
import { PhotoCanvas } from '../../PhotoCanvas';
import { SectionHead } from '../../SectionHead';
import type { ModeContext, ModeModule, ModeView } from '../types';
import { DEFAULT_GRID, gridPattern, SHAPES, type GridSettings, type Shape } from './grid-warp';
import { LINE_SYMBOLS, LINE_UPPER, randomFrom } from './lineal';
import { Slider, Toggle } from './shared';

function useGridMode({ marker, setMarker }: ModeContext): ModeView {
  const [g, setG] = useState<GridSettings>(DEFAULT_GRID);
  const [width, setWidth] = useState(100);
  const [height, setHeight] = useState(100);
  const set = (patch: Partial<GridSettings>) => setG((v) => ({ ...v, ...patch }));

  const result = useMemo(() => gridPattern(g), [g]);
  const layer: Layer | null = result.strokes.length ? { marker, strokes: result.strokes } : null;
  const tooMany = result.points > MAX_POINTS;
  // Width / Height set the pattern's proportions (and the shape sent to the bottle).
  const aspect = width / height;

  const main = (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        <Slider id="g-w" label="Width %" min={30} max={300} step={5} value={width} onChange={setWidth} />
        <Slider id="g-h" label="Height %" min={30} max={300} step={5} value={height} onChange={setHeight} />
        <Slider id="g-cols" label="Columns" min={1} max={40} value={g.columns} onChange={(columns) => set({ columns })} />
        <Slider id="g-rows" label="Rows" min={1} max={40} value={g.rows} onChange={(rows) => set({ rows })} />
        <Slider id="g-wx" label="Wave width" min={0} max={1} step={0.05} value={g.waveX} onChange={(waveX) => set({ waveX })} />
        <Slider id="g-wy" label="Wave height" min={0} max={1} step={0.05} value={g.waveY} onChange={(waveY) => set({ waveY })} />
        <Slider id="g-fx" label="Waves across" min={0} max={5} step={0.25} value={g.freqX} onChange={(freqX) => set({ freqX })} />
        <Slider id="g-fy" label="Waves down" min={0} max={5} step={0.25} value={g.freqY} onChange={(freqY) => set({ freqY })} />
        <Slider id="g-ph" label="Shift" min={0} max={1} step={0.02} value={g.phase} onChange={(phase) => set({ phase })} />
        <Slider id="g-var" label="Variation" min={0} max={1} step={0.05} value={g.variation} onChange={(variation) => set({ variation })} />
        <Button onClick={() => set({ seed: g.seed + 1 })}>Shuffle</Button>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        <label className="flex items-center gap-1.5">
          Shape
          <select
            value={g.shape}
            disabled={g.mix}
            onChange={(e) => set({ shape: e.target.value as Shape })}
            className="h-8 rounded-md border border-ink bg-white px-2 text-ui disabled:opacity-30"
          >
            {SHAPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        {g.shape === 'letters' && !g.mix && (
          <>
            <label className="flex items-center gap-1.5">
              Text
              <input
                type="text"
                value={g.text}
                maxLength={200}
                onChange={(e) => set({ text: e.target.value })}
                className="h-8 w-44 rounded-md border border-ink bg-white px-2 text-ui"
              />
            </label>
            <Button onClick={() => set({ text: randomFrom(LINE_UPPER) })} title="Random letters made only of lines">
              Random letters
            </Button>
            <Button onClick={() => set({ text: randomFrom(LINE_SYMBOLS) })} title="Random symbols made only of lines (no dots)">
              Random symbols
            </Button>
            <Slider id="g-wt" label="Weight" min={1} max={6} value={g.weight} onChange={(weight) => set({ weight })} />
          </>
        )}
        {(g.shape !== 'letters' || g.mix) && (
          <Slider id="g-den" label="Lines per cell" min={1} max={12} value={g.density} onChange={(density) => set({ density })} />
        )}
        <Slider id="g-mar" label="Margin" min={0} max={0.4} step={0.02} value={g.margin} onChange={(margin) => set({ margin })} />
        <Toggle label="Mix shapes" on={g.mix} set={(mix) => set({ mix })} />
        <Toggle label="Show grid" on={g.showGrid} set={(showGrid) => set({ showGrid })} />
      </div>
      <MarkerPicker active={marker} onPick={setMarker} />
      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="bg-white outline outline-ink" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
          {layer && <PhotoCanvas layer={layer} cols={160} />}
        </div>
      </div>
      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${tooMany ? 'text-accent' : 'text-sub'}`}>
        {`${g.columns} × ${g.rows} grid · ${result.strokes.length.toLocaleString()} strokes · ${result.points.toLocaleString()} points${tooMany ? ' — too many, use fewer cells or lines per cell' : ''}`}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Grid" />
      <div className="p-3 text-note text-sub wide:border-b wide:border-rule-soft">
        Columns and rows stretch and squash in waves. Each cell holds one letter of your text (it repeats to fill the grid), stretched to the cell: tall and thin, or short and wide.
      </div>
    </>
  );

  function payload() {
    if (!layer) return 'Nothing to draw. Type some text, pick a shape or turn on Show grid.';
    if (tooMany) {
      return `Too detailed to send (${result.points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Use fewer cells or lines per cell.`;
    }
    return { layers: [layer], aspect };
  }

  return { main, side, payload };
}

export const gridMode: ModeModule = {
  tabs: [{ id: 'gridwarp', label: 'Grid' }],
  use: useGridMode,
};
