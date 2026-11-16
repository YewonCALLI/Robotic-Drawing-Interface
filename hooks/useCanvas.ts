import { useEffect, useRef, useState } from 'react';

type Paint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/** A HiDPI canvas that tracks its CSS size and repaints on every render. */
export function useCanvas(paint: Paint) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !size.width || !size.height) return;
    const dpi = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size.width * dpi);
    canvas.height = Math.round(size.height * dpi);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
    paint(ctx, size.width, size.height);
  });

  return ref;
}
