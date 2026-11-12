'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SamPoint } from '@/lib/layers';
import type { SamRequest, SamResponse } from '@/workers/sam.worker';

export type SegmenterState = 'idle' | 'loading' | 'encoding' | 'ready' | 'error';

type Pending = { resolve: (v: SamResponse) => void; reject: (e: Error) => void };

/** Owns the SlimSAM worker. Call `encode` once per source image, then `decode` per click. */
export function useSegmenter() {
  const worker = useRef<Worker | null>(null);
  const pending = useRef(new Map<number, Pending>());
  const nextId = useRef(1);
  const [state, setState] = useState<SegmenterState>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  const getWorker = useCallback(() => {
    if (worker.current) return worker.current;
    const w = new Worker(new URL('../workers/sam.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<SamResponse>) => {
      if (data.type === 'progress') {
        setProgress(data.progress);
        return;
      }
      const p = pending.current.get(data.id);
      if (!p) return;
      pending.current.delete(data.id);
      if (data.type === 'error') p.reject(new Error(data.error));
      else p.resolve(data);
    };
    worker.current = w;
    return w;
  }, []);

  useEffect(() => () => worker.current?.terminate(), []);

  const request = useCallback(
    (msg: Omit<SamRequest, 'id'>, transfer: Transferable[] = []) =>
      new Promise<SamResponse>((resolve, reject) => {
        const id = nextId.current++;
        pending.current.set(id, { resolve, reject });
        getWorker().postMessage({ ...msg, id }, transfer);
      }),
    [getWorker],
  );

  const encode = useCallback(
    async (source: HTMLCanvasElement) => {
      setError('');
      setState(worker.current ? 'encoding' : 'loading');
      const { width, height } = source;
      const pixels = source.getContext('2d')!.getImageData(0, 0, width, height).data;
      try {
        await request({ type: 'encode', width, height, pixels } as Omit<SamRequest, 'id'>, [pixels.buffer]);
        setState('ready');
      } catch (e) {
        setState('error');
        setError(e instanceof Error ? e.message : 'Segmentation model could not load.');
      }
    },
    [request],
  );

  const decode = useCallback(
    async (points: SamPoint[]) => {
      const res = await request({ type: 'decode', points } as Omit<SamRequest, 'id'>);
      if (res.type !== 'mask') throw new Error('Unexpected response');
      return res.mask;
    },
    [request],
  );

  return { state, progress, error, encode, decode };
}
