'use client';
import { useEffect, useRef, useState } from 'react';
import type { Lines } from '@/lib/patterns';

const TIMEOUT_MS = 30_000;

type Callbacks = {
  onStatus: (message: string) => void;
  onResult: (lines: Lines) => void;
  onError: (error: string) => void;
};

/** Runs user Python in a Pyodide Web Worker, with a 30s kill switch. */
export function usePythonRunner({ onStatus, onResult, onError }: Callbacks) {
  const [busy, setBusy] = useState(false);
  const worker = useRef<Worker | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      worker.current?.terminate();
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
  };

  function run(code: string, spacing: number, seed: number) {
    setBusy(true);
    onStatus('Starting Python…');
    if (!worker.current) worker.current = new Worker('/python-worker.js');
    const wk = worker.current;

    wk.onmessage = ({ data }) => {
      if (data.status) {
        onStatus('Loading Python for the first run…');
        return;
      }
      if (timer.current) clearTimeout(timer.current);
      setBusy(false);
      if (data.error) onError(data.error);
      else onResult(data.lines);
    };
    wk.onerror = () => {
      if (timer.current) clearTimeout(timer.current);
      setBusy(false);
      onError('Python could not load. Check your connection and try again.');
      stop();
    };
    timer.current = setTimeout(() => {
      stop();
      setBusy(false);
      onError('Execution stopped after 30 seconds. Reduce the pattern complexity and try again.');
    }, TIMEOUT_MS);

    wk.postMessage({ code, spacing, seed });
  }

  return { busy, run };
}
