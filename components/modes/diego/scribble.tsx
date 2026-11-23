'use client';
/**
 * Scribble mode: the photo drawn as tangled lines that criss-cross the dark areas. With several
 * lines and Color zones on, the photo is split into that many colour zones: each line fills only
 * its zone, in the marker closest to the zone's colour (you can change it). With Color zones off,
 * every line covers the whole photo.
 * Algorithm in ./scribble-lines.ts.
 */
import { useEffect, useMemo, useState } from 'react';
import { MARKERS, type Layer } from '@/lib/pattern';
import { MAX_POINTS } from '@/lib/photo';
import { Button } from '../../Button';
import { MarkerPicker } from '../../MarkerPicker';
import { PhotoCanvas } from '../../PhotoCanvas';
import { SectionHead } from '../../SectionHead';
import type { ModeContext, ModeModule, ModeView } from '../types';
import { colorZones, DEFAULT_SCRIBBLE, scribble, type ScribbleSettings } from './scribble-lines';
import { nearestMarker, Slider, Toggle, usePhotoSource } from './shared';

const MAX_LINES = 4;
/** Colours lines 2–4 start with when Color zones is off (indexes into MARKERS): Red, Blue, Gold. */
const DEFAULT_EXTRA = [4, 5, 1];

function useScribbleMode({ active, marker, setMarker }: ModeContext): ModeView {
  const photo = usePhotoSource(active !== null);
  const [s, setS] = useState<ScribbleSettings>(DEFAULT_SCRIBBLE);
  const update = (patch: Partial<ScribbleSettings>) => setS((v) => ({ ...v, ...patch }));
  const [count, setCount] = useState(1);
  const [zonesOn, setZonesOn] = useState(true);
  /** Colours the user picked by hand, per line; everything else is automatic. */
  const [picked, setPicked] = useState<Record<number, number>>({});
  /** Which line the MarkerPicker is colouring. */
  const [editing, setEditing] = useState(0);
  const useZones = zonesOn && count > 1;

  // A new photo or a different split gives new zones, so hand-picked colours start over.
  useEffect(() => setPicked({}), [photo.source, count, useZones]);

  const zones = useMemo(
    () => (photo.source && useZones ? colorZones(photo.source, count, 2) : null),
    [photo.source, useZones, count],
  );
  const auto = Array.from({ length: count }, (_, k) =>
    zones ? nearestMarker(zones.colors[k]) : k === 0 ? marker : DEFAULT_EXTRA[k - 1],
  );
  const colors = auto.map((c, k) => picked[k] ?? c);

  // Each line is its own walk over its own points: inside its colour zone, or over the whole photo.
  const results = useMemo(
    () =>
      photo.source
        ? Array.from({ length: count }, (_, k) =>
            scribble(photo.source!, { ...s, seed: s.seed * 13 + k * 1009 }, zones?.masks[k]))
        : [],
    [photo.source, s, count, zones],
  );
  const lines: Layer[] = results
    .map((r, k) => ({ marker: colors[k], strokes: r.strokes }))
    .filter((l) => l.strokes.length);
  const points = results.reduce((n, r) => n + r.points, 0);
  const jumps = results.reduce((n, r) => n + r.jumps, 0);
  const tooMany = points > MAX_POINTS;
  const { aspect } = photo;

  function pickColor(m: number) {
    // One plain line keeps using the studio's shared marker, like the other modes.
    if (count === 1) setMarker(m);
    else setPicked((p) => ({ ...p, [editing]: m }));
  }
  function setLineCount(n: number) {
    setCount(n);
    if (editing >= n) setEditing(0);
  }

  const main = (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        {photo.picker}
        <Slider id="s-lines" label="Lines" min={1} max={MAX_LINES} value={count} onChange={setLineCount} />
        <Slider id="s-points" label="Points" min={100} max={8000} step={100} value={s.points} onChange={(points) => update({ points })} />
        <Slider id="s-contrast" label="Contrast" min={0.5} max={5} step={0.1} value={s.contrast} onChange={(contrast) => update({ contrast })} />
        <Slider id="s-def" label="Definition" min={1} max={10} step={0.5} value={s.definition} onChange={(definition) => update({ definition })} />
        <Slider id="s-flow" label="Flow" min={0} max={10} value={s.flow} onChange={(flow) => update({ flow })} />
        <Toggle label="Color zones" on={zonesOn} set={setZonesOn} />
        <Toggle label="One line" on={s.continuous} set={(continuous) => update({ continuous })} />
        <Toggle label="Invert" on={s.invert} set={(invert) => update({ invert })} />
        <Toggle label="Remove background" on={photo.removeBg} set={photo.setRemoveBg} />
        <Button onClick={() => update({ seed: s.seed + 1 })}>Shuffle</Button>
      </div>
      {count > 1 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink" role="group" aria-label="Line being coloured">
          <span className="text-note text-sub">{useZones ? 'Zone colours (from the photo) —' : 'Colour of'}</span>
          {colors.map((c, k) => (
            <Button key={k} filled={editing === k} onClick={() => setEditing(k)} aria-pressed={editing === k}>
              <span
                className="mr-1.5 inline-block size-3 rounded-full border"
                style={{ background: MARKERS[c].color, borderColor: MARKERS[c].outline ?? MARKERS[c].color }}
                aria-hidden="true"
              />
              Line {k + 1}
            </Button>
          ))}
        </div>
      )}
      <MarkerPicker active={count === 1 ? marker : colors[editing] ?? marker} onPick={pickColor} />
      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="relative bg-white outline outline-ink" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
          {lines.length ? (
            lines.map((l, k) => (
              <div key={k} className="absolute inset-0">
                <PhotoCanvas layer={l} cols={160} />
              </div>
            ))
          ) : (
            <div className="flex size-full items-center justify-center p-4 text-center text-ui text-ink">
              {photo.removing ? 'Removing background…' : 'Add a photo to turn it into a scribble.'}
            </div>
          )}
        </div>
      </div>
      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${photo.error || tooMany ? 'text-accent' : 'text-sub'}`}>
        {photo.error ||
          (results.length
            ? `${count} ${count === 1 ? 'line' : 'lines'} · ${points.toLocaleString()} points · ${jumps.toLocaleString()} long jumps${tooMany ? ' — too many, use fewer points or lines' : ''}`
            : 'Darker parts get more of the line.')}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Scribble" meta={photo.name || undefined} />
      {photo.thumbnail}
    </>
  );

  function payload() {
    if (!lines.length) return photo.image ? 'Nothing to draw. Lower Contrast or try Invert.' : 'Add a photo first.';
    if (tooMany) {
      return `Too detailed to send (${points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Use fewer points or lines.`;
    }
    // One layer per marker: lines that share a colour are sent together.
    const byMarker = new Map<number, Layer>();
    for (const l of lines) {
      const same = byMarker.get(l.marker);
      if (same) same.strokes.push(...l.strokes);
      else byMarker.set(l.marker, { marker: l.marker, strokes: [...l.strokes] });
    }
    return { layers: [...byMarker.values()], aspect };
  }

  return { main, side, payload };
}

export const scribbleMode: ModeModule = {
  tabs: [{ id: 'scribble', label: 'Scribble' }],
  use: useScribbleMode,
};
