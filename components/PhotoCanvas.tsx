'use client';
import { useCanvas } from '@/hooks/useCanvas';
import { DEFAULT_MARKER, MARKERS, type Layer } from '@/lib/pattern';

/** Draws a photo-mode layer (normalized field coordinates) in its marker colour. */
export function PhotoCanvas({ layer, cols }: { layer: Layer | null; cols: number }) {
  const canvasRef = useCanvas((ctx, w, h) => {
    if (!layer) return;
    const ink = MARKERS[layer.marker] ?? MARKERS[DEFAULT_MARKER];
    // Roughly a marker line at this cell size, so the preview shows the real tone.
    const thickness = Math.max(1, (w / Math.max(1, cols)) * 0.13);
    ctx.lineCap = ctx.lineJoin = 'round';
    const pass = (color: string, width: number) => {
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = width;
      for (const stroke of layer.strokes) {
        ctx.beginPath();
        if (stroke.length === 1) {
          ctx.arc(stroke[0][0] * w, stroke[0][1] * h, width / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          stroke.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
          ctx.stroke();
        }
      }
    };
    if (ink.outline) pass(ink.outline, thickness + 1.5);
    pass(ink.color, thickness);
  });
  return <canvas ref={canvasRef} aria-label="Pattern made from the photo" className="block size-full" />;
}
