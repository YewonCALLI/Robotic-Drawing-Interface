import { useId } from 'react';
import { builtin, type Preset } from '@/lib/patterns';

/** Small SVG thumbnail of a preset's strokes. Uses currentColor. */
export function Tile({ preset }: { preset: Preset }) {
  const clipId = useId();
  const lines = preset.lines || builtin(preset.id, 12);
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <rect width="100" height="100" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`} fill="none" stroke="currentColor" strokeWidth="1.3">
        {lines.slice(0, 300).map((l, i) => (
          <polyline key={i} points={l.map((p) => p.map((n) => n.toFixed(3)).join(',')).join(' ')} />
        ))}
      </g>
    </svg>
  );
}
