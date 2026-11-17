'use client';
import { useRef } from 'react';
import type { Photo } from '@/hooks/usePhoto';
import { rowsFor } from '@/lib/photo';
import { Button } from './Button';
import type { PhotoMode } from '@/lib/glyphs';

function Slider({ label, value, min, max, step, format, onChange }: {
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

/** Photo picker and conversion settings for the ASCII / Glyph modes. */
export function PhotoControls({ photo, mode }: { photo: Photo; mode: PhotoMode }) {
  const input = useRef<HTMLInputElement>(null);
  const { settings, update } = photo;
  return (
    // Two rows: buttons on top, sliders below (2 per row on small screens, 4 on desktop).
    <div className="flex shrink-0 flex-col gap-2 border-b border-rule-soft px-2.5 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) photo.load(file);
          e.target.value = '';
        }}
      />
      <Button filled={!photo.image} onClick={() => input.current?.click()}>
        {photo.image ? 'Change photo' : 'Add photo'}
      </Button>
      {mode === 'ascii' && (
        <div className="flex" role="group" aria-label="ASCII style">
          {(['outline', 'ramp'] as const).map((style, i) => (
            <Button
              key={style}
              filled={settings.style === style}
              aria-pressed={settings.style === style}
              onClick={() => update({ style })}
              className={i ? 'rounded-l-none' : 'rounded-r-none border-r-0'}
            >
              {style === 'outline' ? 'Outline' : 'Ramp'}
            </Button>
          ))}
        </div>
      )}
      <Button
        filled={photo.removeBg}
        aria-pressed={photo.removeBg}
        disabled={!photo.image || photo.removing}
        onClick={() => photo.setRemoveBg(!photo.removeBg)}
        title="Find the subject and drop the background (runs on this device)"
      >
        {photo.removing ? 'Removing…' : 'Remove background'}
      </Button>
      <Button filled={settings.invert} aria-pressed={settings.invert} onClick={() => update({ invert: !settings.invert })}>
        Invert
      </Button>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 studio:grid-cols-4">
      <Slider
        label="Columns"
        value={settings.columns}
        min={12}
        max={80}
        step={1}
        format={(v) => `${v}×${rowsFor(v, photo.aspect)}`}
        onChange={(columns) => update({ columns })}
      />
      <Slider
        label="Contrast"
        value={settings.contrast}
        min={0.5}
        max={2.5}
        step={0.05}
        format={(v) => v.toFixed(1)}
        onChange={(contrast) => update({ contrast })}
      />
      <Slider
        label="Brightness"
        value={settings.brightness}
        min={-0.5}
        max={0.5}
        step={0.01}
        format={(v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`}
        onChange={(brightness) => update({ brightness })}
      />
      <Slider
        label="Detail"
        value={settings.detail}
        min={0}
        max={2}
        step={0.05}
        format={(v) => v.toFixed(1)}
        onChange={(detail) => update({ detail })}
      />
      </div>
    </div>
  );
}
