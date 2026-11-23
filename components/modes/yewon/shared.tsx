'use client';
/** Small pieces shared by Yewon's modes (Tile, L-system). */
import type { ReactNode } from 'react';
import { useCanvas } from '@/hooks/useCanvas';
import { DEFAULT_MARKER, MARKERS, type Layer } from '@/lib/pattern';
import { Button } from '../../Button';

/** A row of joined toggle buttons where one is chosen. */
export function Segmented<T extends string | number>({ items, value, onChange, label }: {
  items: readonly { id: T; label: ReactNode }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div className="flex" role="group" aria-label={label}>
      {items.map((item, i) => (
        <Button
          key={String(item.id)}
          filled={value === item.id}
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
          className={`gap-1.5 ${i > 0 ? 'rounded-l-none' : ''} ${i < items.length - 1 ? 'rounded-r-none border-r-0' : ''}`}
        >
          {item.label}
        </Button>
      ))}
    </div>
  );
}

/** A small dot in a marker's colour. */
export function Swatch({ marker }: { marker: number }) {
  const ink = MARKERS[marker] ?? MARKERS[DEFAULT_MARKER];
  return <span aria-hidden="true" className="block size-3 rounded-full border" style={{ background: ink.color, borderColor: ink.outline ?? ink.color }} />;
}

/** Draw layers (0–1 field coordinates) onto a w × h canvas in their marker colours. A one-point stroke is a dot. */
export function drawLayers(ctx: CanvasRenderingContext2D, layers: Layer[], w: number, h: number) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const layer of layers) {
    const ink = MARKERS[layer.marker] ?? MARKERS[DEFAULT_MARKER];
    const pass = (color: string, width: number) => {
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = width;
      for (const stroke of layer.strokes) {
        ctx.beginPath();
        if (stroke.length === 1) {
          ctx.arc(stroke[0][0] * w, stroke[0][1] * h, width, 0, Math.PI * 2);
          ctx.fill();
        } else {
          stroke.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * w, y * h) : ctx.lineTo(x * w, y * h)));
          ctx.stroke();
        }
      }
    };
    if (ink.outline) pass(ink.outline, 2.5); // light inks get a grey edge
    pass(ink.color, 1.5);
  }
}

/** All layers in their marker colours. */
export function LayersCanvas({ layers, label }: { layers: Layer[]; label: string }) {
  const canvasRef = useCanvas((ctx, w, h) => drawLayers(ctx, layers, w, h));
  return <canvas ref={canvasRef} aria-label={label} className="block size-full" />;
}

/** Total points across all layers, to check against the bridge's limit. */
export const countPoints = (layers: Layer[]) =>
  layers.reduce((sum, layer) => sum + layer.strokes.reduce((n, stroke) => n + stroke.length, 0), 0);
