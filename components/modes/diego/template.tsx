'use client';
/**
 * Starting point for a new pattern mode (shown as the "Template" tab). To make your own:
 *   1. Copy this file to components/modes/diego/<your-mode>.tsx and rename things
 *      (the tab id must be unique across all modes).
 *   2. In diego/index.ts, import it and add it to DIEGO_MODES.
 * Keep your mode's code in this folder so two people rarely edit the same file. Shared files
 * (Studio, lib/pattern.ts, modes/types.ts) are best changed in a separate PR.
 *
 * Reusable pieces (import them; don't copy or edit them):
 *   - useBackgroundRemoval(image, enabled) from '@/hooks/useBackgroundRemoval': cut-out photo,
 *     using the same U²-Net model the ASCII/Glyph modes load (loaded once, shared).
 *   - MarkerPicker, PhotoCanvas, Button, SectionHead from components/.
 *   - Glyph sets and Hershey letters from lib/glyphs.ts and lib/hershey.ts.
 */
import { useMemo, useState } from 'react';
import type { Layer } from '@/lib/pattern';
import { MarkerPicker } from '../../MarkerPicker';
import { PhotoCanvas } from '../../PhotoCanvas';
import { SectionHead } from '../../SectionHead';
import type { ModeContext, ModeModule, ModeView } from '../types';

/** Example: concentric circles. Each stroke is a list of [x, y] in 0–1 over the bottle field. */
function rings(count: number, marker: number): Layer {
  const strokes = Array.from({ length: count }, (_, i) => {
    const r = ((i + 1) / count) * 0.45;
    return Array.from({ length: 65 }, (_, k): [number, number] => {
      const t = (k / 64) * Math.PI * 2;
      return [0.5 + r * Math.cos(t), 0.5 + r * Math.sin(t)];
    });
  });
  return { marker, strokes };
}

function useTemplateMode({ marker, setMarker }: ModeContext): ModeView {
  const [count, setCount] = useState(5);
  const layer = useMemo(() => rings(count, marker), [count, marker]);

  const main = (
    <>
      <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-rule-soft px-2.5 py-2 text-ui text-ink">
        <label htmlFor="rings">Rings</label>
        <input id="rings" type="range" min={1} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} />
        <output className="text-note text-sub">{count}</output>
      </div>
      <MarkerPicker active={marker} onPick={setMarker} />
      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="aspect-square w-[min(100cqw,100cqh)] bg-white outline outline-ink">
          <PhotoCanvas layer={layer} cols={count * 2} />
        </div>
      </div>
      <p className="m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note text-sub">
        One line of help for this mode.
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Template" />
      <div className="p-3 text-note text-sub wide:border-b wide:border-rule-soft">Anything useful: a preview, tips…</div>
    </>
  );

  return { main, side, payload: () => ({ layers: [layer] }) };
}

export const templateMode: ModeModule = {
  tabs: [{ id: 'template', label: 'Template' }],
  use: useTemplateMode,
};
