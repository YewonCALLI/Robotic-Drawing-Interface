'use client';
/** Pieces shared by Diego's photo modes (Hatch, Parallel): photo loading, sliders, toggles. */
import { useEffect, useRef, useState } from 'react';
import { useBackgroundRemoval } from '@/hooks/useBackgroundRemoval';
import { MARKERS } from '@/lib/pattern';
import { Button } from '../../Button';

const SAMPLE = { url: '/samples/default.jpg', name: 'Sample photo' };

/** A photo loaded in the browser (sample photo the first time the tab opens), with optional background removal. */
export function usePhotoSource(active: boolean) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [removeBg, setRemoveBg] = useState(false);
  const bg = useBackgroundRemoval(image, removeBg);
  const input = useRef<HTMLInputElement>(null);

  const tried = useRef(false);
  useEffect(() => {
    if (!active || image || tried.current) return;
    tried.current = true;
    const img = new Image();
    img.onload = () => {
      setImage((c) => c ?? img);
      setUrl((c) => c || SAMPLE.url);
      setName((c) => c || SAMPLE.name);
    };
    img.src = SAMPLE.url;
  }, [active, image]);

  useEffect(() => () => {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  }, [url]);

  useEffect(() => {
    if (bg.error) {
      setRemoveBg(false);
      setError(bg.error);
    }
  }, [bg.error]);

  function load(file: File) {
    tried.current = true;
    if (!file.type.startsWith('image/')) return setError('Choose an image file (JPG, PNG…).');
    const next = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImage(img);
      setUrl(next);
      setName(file.name);
      setError('');
    };
    img.onerror = () => {
      URL.revokeObjectURL(next);
      setError('This image could not be opened. Try a JPG or PNG.');
    };
    img.src = next;
  }

  const source = removeBg ? bg.canvas : image;
  const aspect = source
    ? source instanceof HTMLImageElement ? source.naturalWidth / source.naturalHeight : source.width / source.height
    : 1;
  const preview = removeBg && bg.url ? bg.url : url;

  /** Hidden file input + Add/Change photo button. */
  const picker = (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) load(file);
          e.target.value = '';
        }}
      />
      <Button filled={!image} onClick={() => input.current?.click()}>{image ? 'Change photo' : 'Add photo'}</Button>
    </>
  );

  /** Grayscale thumbnail for the side column. */
  const thumbnail = (
    <div className="flex justify-center p-3 wide:border-b wide:border-rule-soft">
      {preview && (
        <img
          src={preview}
          alt="Source photo"
          className="block h-16 w-auto bg-hover object-contain outline outline-rule-soft grayscale wide:h-auto wide:w-full"
        />
      )}
    </div>
  );

  return { image, source, aspect, name, error, removeBg, setRemoveBg, removing: bg.removing, picker, thumbnail };
}

export function Slider({ id, label, min, max, step = 1, value, onChange }: {
  id: string; label: string; min: number; max: number; step?: number; value: number; onChange: (v: number) => void;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output className="w-8 text-note text-sub">{value}</output>
    </span>
  );
}

export function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-1">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      {label}
    </label>
  );
}

const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The marker closest to an RGB colour (White is skipped: it would vanish on the white preview). */
export function nearestMarker([r, g, b]: [number, number, number]) {
  let best = 7, bestD = Infinity;
  MARKERS.forEach((m, i) => {
    if (i === 0) return;
    const [mr, mg, mb] = hexRgb(m.color);
    // Weighted RGB distance (closer to how different colours look than plain RGB).
    const d = 2 * (r - mr) ** 2 + 4 * (g - mg) ** 2 + 3 * (b - mb) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
