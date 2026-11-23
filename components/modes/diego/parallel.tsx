'use client';
/**
 * Parallel mode: the photo drawn only with parallel lines at one angle. Darker regions repeat
 * more lines, lighter regions fewer. Algorithm in ./parallel-lines.ts.
 */
import { useMemo, useState } from 'react';
import type { Layer } from '@/lib/pattern';
import { MAX_POINTS } from '@/lib/photo';
import { MarkerPicker } from '../../MarkerPicker';
import { PhotoCanvas } from '../../PhotoCanvas';
import { SectionHead } from '../../SectionHead';
import type { ModeContext, ModeModule, ModeView } from '../types';
import { DEFAULT_PARALLEL, parallel, type ParallelSettings } from './parallel-lines';
import { Slider, Toggle, usePhotoSource } from './shared';

function useParallelMode({ active, marker, setMarker }: ModeContext): ModeView {
  const photo = usePhotoSource(active !== null);
  const [s, setS] = useState<ParallelSettings>(DEFAULT_PARALLEL);
  const update = (patch: Partial<ParallelSettings>) => setS((v) => ({ ...v, ...patch }));

  const result = useMemo(() => (photo.source ? parallel(photo.source, s) : null), [photo.source, s]);
  const layer: Layer | null = useMemo(
    () => (result && result.strokes.length ? { marker, strokes: result.strokes } : null),
    [result, marker],
  );
  const tooMany = result ? result.points > MAX_POINTS : false;
  const { aspect } = photo;

  const main = (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        {photo.picker}
        <Slider id="p-tones" label="Tones" min={2} max={8} value={s.tones} onChange={(tones) => update({ tones })} />
        <Slider id="p-min" label="Gap min" min={2} max={200} value={s.minGap} onChange={(minGap) => update({ minGap, maxGap: Math.max(minGap, s.maxGap) })} />
        <Slider id="p-max" label="Gap max" min={2} max={200} value={s.maxGap} onChange={(maxGap) => update({ maxGap, minGap: Math.min(maxGap, s.minGap) })} />
        <Slider id="p-angle" label="Angle" min={0} max={175} step={5} value={s.angle} onChange={(angle) => update({ angle })} />
        <Slider id="p-detail" label="Detail" min={60} max={320} step={10} value={s.detail} onChange={(detail) => update({ detail })} />
        <Slider id="p-smooth" label="Smooth" min={0} max={6} value={s.smooth} onChange={(smooth) => update({ smooth })} />
        <Slider id="p-area" label="Min region" min={0} max={40} value={s.minArea} onChange={(minArea) => update({ minArea })} />
        <Toggle label="Outlines" on={s.outlines} set={(outlines) => update({ outlines })} />
        <Toggle label="White = blank" on={s.blankLight} set={(blankLight) => update({ blankLight })} />
        <Toggle label="Split by color" on={s.colors} set={(colors) => update({ colors })} />
        <Toggle label="Invert" on={s.invert} set={(invert) => update({ invert })} />
        <Toggle label="Remove background" on={photo.removeBg} set={photo.setRemoveBg} />
      </div>
      <MarkerPicker active={marker} onPick={setMarker} />
      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="bg-white outline outline-ink" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
          {layer ? (
            <PhotoCanvas layer={layer} cols={160} />
          ) : (
            <div className="flex size-full items-center justify-center p-4 text-center text-ui text-ink">
              {photo.removing ? 'Removing background…' : 'Add a photo to turn it into parallel lines.'}
            </div>
          )}
        </div>
      </div>
      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${photo.error || tooMany ? 'text-accent' : 'text-sub'}`}>
        {photo.error ||
          (result
            ? `${result.lines.toLocaleString()} lines · ${result.strokes.length.toLocaleString()} strokes · ${result.points.toLocaleString()} points${tooMany ? ' — too many, raise Gap min or lower detail' : ''}`
            : 'Darker parts repeat more lines.')}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Parallel" meta={photo.name || undefined} />
      {photo.thumbnail}
    </>
  );

  function payload() {
    if (!layer) return photo.image ? 'Nothing to draw. Lower "Tones" or turn off "White = blank".' : 'Add a photo first.';
    if (result && result.points > MAX_POINTS) {
      return `Too detailed to send (${result.points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Raise Gap min or lower Detail.`;
    }
    return { layers: [layer], aspect };
  }

  return { main, side, payload };
}

export const parallelMode: ModeModule = {
  tabs: [{ id: 'parallel', label: 'Parallel' }],
  use: useParallelMode,
};
