'use client';
import { useCanvas } from '@/hooks/useCanvas';
import { drawGuide, drawRepeats, type Step, type Stroke } from '@/lib/pattern';

export function RepeatPreview({ strokes, step }: { strokes: Stroke[]; step: Step }) {
  const canvasRef = useCanvas((ctx, w, h) => {
    drawGuide(ctx, w / 3, 0, w / 3, h, false);
    drawGuide(ctx, (w * 2) / 3, 0, (w * 2) / 3, h, false);
    drawGuide(ctx, 0, h / 2, w, h / 2, false);
    drawRepeats(ctx, strokes, w, h, 3, 2, step, Math.max(1.5, h * 0.01));
  });
  return (
    <canvas
      ref={canvasRef}
      aria-label="Tile repeated horizontally and vertically"
      className="block aspect-[1.5] w-full outline outline-rule-soft"
    />
  );
}
