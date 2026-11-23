'use client';
/**
 * Type 3D mode (no photo): text on a 3D wave surface seen in perspective (surf, swells, ripple,
 * hill, dunes, saddle, flag), or wrapped around a transparent, twisting shape (cylinder,
 * sphere, cone, hourglass, vase, prism or flat ribbon), so the
 * text forms a 3D ribbon — spread out in front, bunched at the sides, reversed on the back.
 * Algorithm in ./type3d-lines.ts.
 */
import { useMemo, useState } from 'react';
import type { Layer } from '@/lib/pattern';
import { MAX_POINTS } from '@/lib/photo';
import { Button } from '../../Button';
import { MarkerPicker } from '../../MarkerPicker';
import { PhotoCanvas } from '../../PhotoCanvas';
import { SectionHead } from '../../SectionHead';
import type { ModeContext, ModeModule, ModeView } from '../types';
import { DEFAULT_TYPE3D, GEOMETRIES, isSurface, type3d, type Geometry, type Type3DSettings } from './type3d-lines';
import { LINE_SYMBOLS, LINE_LOWER, randomFrom } from './lineal';
import { Slider, Toggle } from './shared';

function useType3DMode({ marker, setMarker }: ModeContext): ModeView {
  const [t, setT] = useState<Type3DSettings>(DEFAULT_TYPE3D);
  const [width, setWidth] = useState(70);
  const [height, setHeight] = useState(100);
  const set = (patch: Partial<Type3DSettings>) => setT((v) => ({ ...v, ...patch }));
  const aspect = width / height;
  const surface = isSurface(t.geometry);

  /** Switching between surfaces and wrapped shapes also switches to rows / letters that suit them. */
  function pickGeometry(geometry: Geometry) {
    const toSurface = isSurface(geometry);
    if (toSurface === surface) return set({ geometry });
    set(toSurface ? { geometry, rows: 28, perTurn: 36 } : { geometry, rows: DEFAULT_TYPE3D.rows, perTurn: DEFAULT_TYPE3D.perTurn });
    if (toSurface) { setWidth(100); setHeight(100); } else { setWidth(70); setHeight(100); }
  }

  const result = useMemo(() => type3d(t, aspect), [t, aspect]);
  const layer: Layer | null = result.strokes.length ? { marker, strokes: result.strokes } : null;
  const tooMany = result.points > MAX_POINTS;

  const main = (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        <label className="flex items-center gap-1.5">
          Text
          <input
            type="text"
            value={t.text}
            maxLength={200}
            onChange={(e) => set({ text: e.target.value })}
            className="h-8 w-44 rounded-md border border-ink bg-white px-2 text-ui"
          />
        </label>
        <Button onClick={() => set({ text: randomFrom(LINE_LOWER) })} title="Random letters made only of lines (no i, j)">
          Random letters
        </Button>
        <Button onClick={() => set({ text: randomFrom(LINE_SYMBOLS) })} title="Random symbols made only of lines (no dots)">
          Random symbols
        </Button>
        <label className="flex items-center gap-1.5">
          Shape
          <select
            value={t.geometry}
            onChange={(e) => pickGeometry(e.target.value as Geometry)}
            className="h-8 rounded-md border border-ink bg-white px-2 text-ui"
          >
            {(['Surface', 'Wrapped'] as const).map((group) => (
              <optgroup key={group} label={group === 'Surface' ? '3D surface' : 'Wrapped around a shape'}>
                {GEOMETRIES.filter((g) => g.group === group).map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        {t.geometry === 'prism' && (
          <Slider id="t-sides" label="Sides" min={3} max={8} value={t.sides} onChange={(sides) => set({ sides })} />
        )}
        <Slider id="t-w" label="Width %" min={30} max={300} step={5} value={width} onChange={setWidth} />
        <Slider id="t-h" label="Height %" min={30} max={300} step={5} value={height} onChange={setHeight} />
        <Slider id="t-rows" label="Rows" min={4} max={80} value={t.rows} onChange={(rows) => set({ rows })} />
        <Slider id="t-size" label="Letter size" min={0.3} max={2} step={0.05} value={t.size} onChange={(size) => set({ size })} />
        <Slider
          id="t-turn"
          label={surface ? 'Letters per row' : 'Spacing'}
          min={8}
          max={80}
          value={t.perTurn}
          onChange={(perTurn) => set({ perTurn })}
        />
        {!surface && (
          <Slider id="t-cov" label="Wrap" min={0.1} max={1} step={0.05} value={t.coverage} onChange={(coverage) => set({ coverage })} />
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        {surface ? (
          <>
            <Slider id="t-tilt" label="Camera angle" min={0} max={85} value={t.tilt} onChange={(tilt) => set({ tilt })} />
            <Slider id="t-lens" label="Perspective" min={0} max={1} step={0.05} value={t.lens} onChange={(lens) => set({ lens })} />
            <Slider id="t-height" label="Wave height" min={0} max={1.5} step={0.05} value={t.height} onChange={(h) => set({ height: h })} />
            {t.geometry !== 'hill' && t.geometry !== 'saddle' && (
              <Slider id="t-waves" label="Waves" min={0.25} max={5} step={0.25} value={t.waves} onChange={(waves) => set({ waves })} />
            )}
            <Slider id="t-phase" label="Move" min={0} max={1} step={0.01} value={t.phase} onChange={(phase) => set({ phase })} />
          </>
        ) : (
          <>
            <Slider id="t-rad" label="Radius" min={0.05} max={0.5} step={0.01} value={t.radius} onChange={(radius) => set({ radius })} />
            <Slider id="t-twist" label="Twist" min={0} max={4} step={0.05} value={t.twist} onChange={(twist) => set({ twist })} />
            <Slider id="t-phase" label="Rotate" min={0} max={1} step={0.01} value={t.phase} onChange={(phase) => set({ phase })} />
            <Slider id="t-sway" label="Sway" min={0} max={1} step={0.05} value={t.sway} onChange={(sway) => set({ sway })} />
            <Slider id="t-persp" label="Perspective" min={0} max={0.6} step={0.05} value={t.perspective} onChange={(perspective) => set({ perspective })} />
            <Toggle label="Show back" on={t.showBack} set={(showBack) => set({ showBack })} />
            <Toggle label="Squash sides" on={t.squash} set={(squash) => set({ squash })} />
          </>
        )}
        <Slider id="t-wt" label="Weight" min={1} max={6} value={t.weight} onChange={(weight) => set({ weight })} />
      </div>
      <MarkerPicker active={marker} onPick={setMarker} />
      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="bg-white outline outline-ink" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
          {layer && <PhotoCanvas layer={layer} cols={160} />}
        </div>
      </div>
      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${tooMany ? 'text-accent' : 'text-sub'}`}>
        {`${t.rows} rows · ${result.strokes.length.toLocaleString()} strokes · ${result.points.toLocaleString()} points${tooMany ? ' — too many, use fewer rows, less wrap or less weight' : ''}`}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Type 3D" />
      <div className="p-3 text-note text-sub wide:border-b wide:border-rule-soft">
        Text on a 3D surface (surf, ripples, dunes…) seen through a camera, or wrapped around a twisting, see-through shape. Pick it in Shape. Twist adds S-bends, Rotate turns it, Wrap sets how far each line goes around.
      </div>
    </>
  );

  function payload() {
    if (!layer) return 'Type some text first.';
    if (tooMany) {
      return `Too detailed to send (${result.points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Use fewer rows, less Wrap or less Weight.`;
    }
    return { layers: [layer], aspect };
  }

  return { main, side, payload };
}

export const type3dMode: ModeModule = {
  tabs: [{ id: 'type3d', label: 'Type 3D' }],
  use: useType3DMode,
};
