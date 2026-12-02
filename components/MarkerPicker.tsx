import { MARKERS } from '@/lib/pattern';
import { Button } from './Button';

type Props = {
  active: number;
  /** Stroke count per marker index (draw mode). */
  counts?: number[];
  onPick: (marker: number) => void;
  /** Draw mode only; without it the picker just chooses a colour. */
  onClearMarker?: () => void;
};

/** Row of the studio's markers. Each marker is a layer; only markers with strokes are sent. */
export function MarkerPicker({ active, counts = [], onPick, onClearMarker }: Props) {
  const current = MARKERS[active];
  const used = counts.filter(Boolean).length;
  return (
    <div data-tour="markers" className="flex shrink-0 items-center justify-between gap-2 border-b border-rule-soft px-2.5 py-2">
      <div className="flex items-center gap-1.5 max-[400px]:gap-1" role="group" aria-label="Marker">
        {MARKERS.map((m, i) => (
          <button
            key={m.name}
            type="button"
            title={m.name}
            aria-label={`${m.name}${counts[i] ? `, ${counts[i]} strokes` : ''}`}
            aria-pressed={i === active}
            onClick={() => onPick(i)}
            className={`relative size-7 cursor-pointer rounded-full border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent studio:size-6 ${
              i === active ? 'ring-2 ring-ink ring-offset-2' : ''
            }`}
            style={{ background: m.color, borderColor: m.outline ?? m.color }}
          >
            {counts[i] > 0 && (
              <span className="absolute -right-0.5 -bottom-0.5 block size-2 rounded-full border border-white bg-ink" aria-hidden="true" />
            )}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <span className="hidden text-note whitespace-nowrap text-sub studio:inline">
          <span className="text-ink">{current.name}</span>
          {used > 0 && <> · {used} marker{used > 1 ? 's' : ''} in use</>}
        </span>
        {onClearMarker ? (
          <Button onClick={onClearMarker} disabled={!counts[active]} aria-label={`Clear ${current.name}`} title={`Clear ${current.name}`}>
            <span className="studio:hidden">Clear</span>
            <span className="hidden studio:inline">Clear {current.name}</span>
          </Button>
        ) : (
          <span className="text-note whitespace-nowrap text-ink studio:hidden">{current.name}</span>
        )}
      </div>
    </div>
  );
}
