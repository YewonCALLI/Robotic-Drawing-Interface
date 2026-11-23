'use client';

/** Labelled range input with a live value readout. */
export function Slider({ label, value, min, max, step, format, onChange }: {
  label: string; value: number; min: number; max: number; step: number;
  format: (v: number) => string; onChange: (v: number) => void;
}) {
  return (
    <label className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-ui text-ink">
      <span className="whitespace-nowrap">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output className="min-w-[3.2em] text-right text-note whitespace-nowrap text-sub tabular-nums">{format(value)}</output>
    </label>
  );
}
