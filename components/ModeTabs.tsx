export type Mode = 'draw' | 'ascii' | 'glyph';

const MODES: { mode: Mode; label: string }[] = [
  { mode: 'draw', label: 'Draw' },
  { mode: 'ascii', label: 'ASCII' },
  { mode: 'glyph', label: 'Glyph' },
];

/** Full-bleed row of tabs divided by rules (design system `btn-row`). */
export function ModeTabs({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div role="tablist" aria-label="Pattern mode" className="grid shrink-0 grid-cols-3 border-b border-ink">
      {MODES.map((m, i) => (
        <button
          key={m.mode}
          type="button"
          role="tab"
          aria-selected={mode === m.mode}
          onClick={() => onChange(m.mode)}
          className={`h-9 cursor-pointer text-ui focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent studio:h-8 ${
            i ? 'border-l border-ink' : ''
          } ${mode === m.mode ? 'bg-ink text-white' : 'bg-white text-ink hover:bg-hover'}`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
