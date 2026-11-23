'use client';
import { useCanvas } from '@/hooks/useCanvas';
import { drawGuide, drawRepeats, type Step, type Stroke } from '@/lib/pattern';

export function RepeatPreview({ strokes, step, columns = 3, rows = 2 }: {
  strokes: Stroke[]; step: Step; columns?: number; rows?: number;
}) {
  const canvasRef = useCanvas((ctx, w, h) => {
    for (let i = 1; i < columns; i++) drawGuide(ctx, (w * i) / columns, 0, (w * i) / columns, h, false);
    for (let j = 1; j < rows; j++) drawGuide(ctx, 0, (h * j) / rows, w, (h * j) / rows, false);
    drawRepeats(ctx, strokes, w, h, columns, rows, step, Math.max(1.5, (h / rows) * 0.02));
  });
  return (
    <canvas
      ref={canvasRef}
      aria-label={`Tile repeated ${columns} across and ${rows} down`}
      style={{ aspectRatio: `${columns} / ${rows}` }}
      className="block w-full outline outline-rule-soft"
    />
  );
}
