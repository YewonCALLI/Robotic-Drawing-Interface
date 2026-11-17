'use client';
import { usePhoto } from '@/hooks/usePhoto';
import { MAX_POINTS } from '@/lib/photo';
import { MarkerPicker } from '../../MarkerPicker';
import { PhotoCanvas } from '../../PhotoCanvas';
import { PhotoControls } from '../../PhotoControls';
import { SectionHead } from '../../SectionHead';
import type { ModeContext, ModeModule, ModeView } from '../types';

/** ASCII and Glyph tabs: turn a photo into characters. Both tabs share the same photo. */
function usePhotoMode({ active, marker, setMarker }: ModeContext): ModeView {
  const kind = active === 'ascii' ? 'ascii' : 'glyph';
  const photo = usePhoto(kind, marker, active !== null);
  const tooMany = photo.result ? photo.result.points > MAX_POINTS : false;

  const main = (
    <>
      <PhotoControls photo={photo} mode={kind} />
      <MarkerPicker active={marker} onPick={setMarker} />

      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div
          className="bg-white outline outline-ink"
          style={{ aspectRatio: photo.aspect, width: `min(100cqw, calc(100cqh * ${photo.aspect}))` }}
        >
          {photo.result ? (
            <PhotoCanvas layer={photo.result.layer} cols={photo.settings.columns} />
          ) : photo.removing ? (
            <div className="flex size-full flex-col items-center justify-center gap-1 p-4 text-center">
              <p className="m-0 text-ui text-ink">Removing background…</p>
              <p className="m-0 text-note text-sub">The first time takes a few seconds while the model loads.</p>
            </div>
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-1 p-4 text-center">
              <p className="m-0 text-ui text-ink">Add a photo to turn it into {kind === 'ascii' ? 'ASCII characters' : 'glyphs'}.</p>
              <p className="m-0 text-note text-sub">The photo stays on this device.</p>
            </div>
          )}
        </div>
      </div>

      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${
        photo.error || tooMany ? 'text-accent' : 'text-sub'
      }`}>
        {photo.error ||
          (photo.result
            ? `${photo.result.characters.toLocaleString()} ${kind === 'ascii' ? 'characters' : 'glyphs'} · ${photo.result.strokes.toLocaleString()} strokes · ${photo.result.points.toLocaleString()} points${
                tooMany ? ' — too many, use fewer columns' : ''
              }`
            : 'Darker parts of the photo get denser characters.')}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Photo" meta={photo.name || undefined} />
      <div className="p-3 wide:border-b wide:border-rule-soft">
        {/* small thumbnail on phones so the sketch gets the space; full width in the side column */}
        <div className="flex justify-center">
          {photo.preview && (
            <img
              src={photo.preview}
              alt="Source photo"
              className="block h-16 w-auto bg-hover object-contain outline outline-rule-soft grayscale wide:h-auto wide:w-full"
            />
          )}
        </div>
      </div>
    </>
  );

  function payload() {
    const result = photo.result;
    if (!result?.layer) return photo.image ? 'The photo turned out blank. Raise the contrast or try Invert.' : 'Add a photo first.';
    if (result.points > MAX_POINTS) {
      return `Too detailed to send (${result.points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Use fewer columns.`;
    }
    // Keep the photo's proportions on the bottle.
    return { layers: [result.layer], aspect: photo.aspect };
  }

  return { main, side, payload };
}

export const photoMode: ModeModule = {
  tabs: [
    { id: 'ascii', label: 'ASCII' },
    { id: 'glyph', label: 'Glyph' },
  ],
  use: usePhotoMode,
};
