'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GLYPH_SETS, type PhotoMode } from '@/lib/glyphs';
import { removeBackground } from '@/lib/background';
import { outlinePattern } from '@/lib/outline';
import { aspectOf, DEFAULT_PHOTO_SETTINGS, measure, photoPattern, toResult, type PhotoSettings } from '@/lib/photo';

/** Outline style samples the photo this many times finer than the character grid. */
const OUTLINE_DETAIL = 3;
/** Shown the first time a photo mode opens, until someone adds their own photo. */
const DEFAULT_PHOTO = { url: '/samples/default.jpg', name: 'Sample photo' };

/** A photo loaded in the browser (never uploaded) and its ASCII / glyph conversion. */
/** `active`: a photo mode is open (the sample photo only loads then, not in Draw mode). */
export function usePhoto(mode: PhotoMode, marker: number, active: boolean) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [settings, setSettings] = useState<PhotoSettings>(DEFAULT_PHOTO_SETTINGS);
  // Background removal: the cut-out is cached per photo; the model loads on first use.
  const [removeBg, setRemoveBg] = useState(false);
  const [cutout, setCutout] = useState<{ image: HTMLImageElement; canvas: HTMLCanvasElement; url: string } | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (!removeBg || !image || cutout?.image === image) return;
    let cancelled = false;
    setRemoving(true);
    setError('');
    removeBackground(image)
      .then((canvas) => {
        if (!cancelled) setCutout({ image, canvas, url: canvas.toDataURL('image/png') });
      })
      .catch(() => {
        if (cancelled) return;
        setRemoveBg(false);
        setError('Background removal failed to load. The photo is used as is.');
      })
      .finally(() => {
        if (!cancelled) setRemoving(false);
      });
    return () => {
      cancelled = true;
    };
  }, [removeBg, image, cutout]);

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  // Load the sample photo the first time a photo mode opens.
  const triedDefault = useRef(false);
  useEffect(() => {
    if (!active || image || triedDefault.current) return;
    triedDefault.current = true;
    const img = new Image();
    img.onload = () => {
      setImage((current) => current ?? img);
      setUrl((current) => current || DEFAULT_PHOTO.url);
      setName((current) => current || DEFAULT_PHOTO.name);
    };
    img.src = DEFAULT_PHOTO.url;
  }, [active, image]);

  function load(file: File) {
    triedDefault.current = true;
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file (JPG, PNG, HEIC…).');
      return;
    }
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

  const source = removeBg ? (cutout?.image === image ? cutout.canvas : null) : image;
  const outline = mode === 'ascii' && settings.style === 'outline';
  const grid = useMemo(() => (source ? measure(source, settings.columns) : null), [source, settings.columns]);
  const fine = useMemo(
    () => (source && outline ? measure(source, settings.columns * OUTLINE_DETAIL) : null),
    [source, outline, settings.columns],
  );
  const result = useMemo(() => {
    if (!grid) return null;
    if (outline && fine) {
      const { strokes, digits } = outlinePattern(fine, grid, settings);
      return toResult(strokes, digits, marker);
    }
    return photoPattern(grid, settings, GLYPH_SETS[mode], marker);
  }, [grid, fine, outline, settings, mode, marker]);

  const update = (patch: Partial<PhotoSettings>) => setSettings((s) => ({ ...s, ...patch }));

  /** What the thumbnail shows: the cut-out when background removal is on. */
  const preview = removeBg && cutout?.image === image ? cutout.url : url;

  /** The photo's width/height; the pattern keeps these proportions on the bottle. */
  const aspect = image ? aspectOf(image) : 1.5;

  return { image, url, preview, aspect, name, error, settings, update, load, grid, result, removeBg, setRemoveBg, removing };
}

export type Photo = ReturnType<typeof usePhoto>;
