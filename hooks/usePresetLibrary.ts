'use client';
import { useEffect, useState } from 'react';
import { presets as defaults, type Preset } from '@/lib/patterns';

const STORAGE_KEY = 'pattern-room-presets';

/** Built-in presets plus user-saved ones, persisted to localStorage. */
export function usePresetLibrary(onStorageFull: () => void) {
  const [library, setLibrary] = useState<Preset[]>(defaults);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const data = JSON.parse(saved);
        if (Array.isArray(data))
          setLibrary([
            ...defaults,
            ...data.filter((p: Preset) => p.kind === 'SAVED' && typeof p.code === 'string' && Array.isArray(p.lines)),
          ]);
      }
    } catch {}
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(library.filter((p) => p.kind === 'SAVED')));
    } catch {
      onStorageFull();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library, hydrated]);

  return [library, setLibrary] as const;
}
