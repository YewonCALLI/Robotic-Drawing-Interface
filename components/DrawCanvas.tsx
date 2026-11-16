'use client';
import { useRef, type PointerEvent } from 'react';
import { useCanvas } from '@/hooks/useCanvas';
import { drawGuide, drawRepeats, phaseOf, type Point, type Step, type Stroke } from '@/lib/pattern';

type Props = {
  strokes: Stroke[];
  step: Step;
  onStrokeStart: (point: Point) => void;
  onStrokeMove: (points: Point[]) => void;
};

export function DrawCanvas({ strokes, step, onStrokeStart, onStrokeMove }: Props) {
  const active = useRef<number | null>(null);
  const canvasRef = useCanvas((ctx, w, h) => {
    drawGuide(ctx, w / 2, 0, w / 2, h, step >= 1);
    drawGuide(ctx, 0, h / 2, w, h / 2, step === 2);
    drawRepeats(ctx, strokes, w, h, 1, 1, step, w * 0.016);
  });

  function toPoint(event: { clientX: number; clientY: number }): Point {
    const bounds = canvasRef.current!.getBoundingClientRect();
    const phase = phaseOf(step);
    return {
      x: Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) + phase.x,
      y: Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)) + phase.y,
    };
  }

  function down(event: PointerEvent<HTMLCanvasElement>) {
    if (active.current !== null || event.button !== 0) return;
    active.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    onStrokeStart(toPoint(event));
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerId !== active.current) return;
    const coalesced = event.nativeEvent.getCoalescedEvents?.() ?? [];
    onStrokeMove((coalesced.length ? coalesced : [event]).map(toPoint));
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerId === active.current) active.current = null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-label="Pattern tile, draw with a mouse or pen"
      className="block size-full cursor-crosshair touch-none"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    />
  );
}
