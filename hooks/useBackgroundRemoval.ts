'use client';
import { useEffect, useState } from 'react';
import { removeBackground } from '@/lib/background';

type Cutout = { image: HTMLImageElement; canvas: HTMLCanvasElement; url: string };

/**
 * Background removal for any mode. While `enabled`, cuts the subject out of `image` and caches
 * the result per image. The model (lib/background.ts) is loaded once and shared by every mode,
 * so using this in another mode costs nothing extra.
 *
 *   const bg = useBackgroundRemoval(image, removeBg);
 *   const source = removeBg ? bg.canvas : image;   // null while it's still working
 */
export function useBackgroundRemoval(image: HTMLImageElement | null, enabled: boolean) {
  const [cutout, setCutout] = useState<Cutout | null>(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled || !image || cutout?.image === image) return;
    let cancelled = false;
    setRemoving(true);
    setError('');
    removeBackground(image)
      .then((canvas) => {
        if (!cancelled) setCutout({ image, canvas, url: canvas.toDataURL('image/png') });
      })
      .catch(() => {
        if (!cancelled) setError('Background removal failed to load. The photo is used as is.');
      })
      .finally(() => {
        if (!cancelled) setRemoving(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, image, cutout]);

  const ready = cutout && cutout.image === image ? cutout : null;
  return {
    /** The photo with a transparent background, or null until it's ready. */
    canvas: ready?.canvas ?? null,
    /** The same as a data URL, for an <img> thumbnail ('' until ready). */
    url: ready?.url ?? '',
    removing,
    error,
  };
}
