'use client';
/**
 * Weave tab. You edit a small draft (which thread is on top at each crossing, and the colour of
 * each thread); it repeats into a cloth, drawn as thread outlines with hatching.
 * The drawing logic lives in lib/weave.ts.
 */
import { useMemo, useState, type PointerEvent } from 'react';
import { useCanvas } from '@/hooks/useCanvas';
import { DEFAULT_MARKER, MARKERS, type Layer } from '@/lib/pattern';
import { MAX_POINTS } from '@/lib/photo';
import { countPoints, cycleColor, resize, SLOTS, START, toggle, weaveLayers, type Draft, type WeaveSettings } from '@/lib/weave';
import { Button } from '../../Button';
import { MarkerPicker } from '../../MarkerPicker';
import { SectionHead } from '../../SectionHead';
import { Slider } from '../../Slider';
import type { ModeContext, ModeModule, ModeView } from '../types';

// ── Defaults: change these to change what the tab opens with ─────────

const DEFAULT_SETTINGS: WeaveSettings = { repeatX: 2, repeatY: 2, width: 0.7, hatch: 6 };
/** Marker for colour slot A, B, C (index into MARKERS: 7 Black, 4 Red, 5 Blue). */
const DEFAULT_PALETTE = [DEFAULT_MARKER, 4, 5];

// ── The tab ──────────────────────────────────────────────────────────

function useWeaveMode({ say }: ModeContext): ModeView {
  const [draft, setDraft] = useState<Draft>(START);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [palette, setPalette] = useState(DEFAULT_PALETTE);
  const [slot, setSlot] = useState(0); // which colour slot the MarkerPicker sets

  const cols = draft.cells[0].length;
  const rows = draft.cells.length;
  const ends = cols * settings.repeatX;
  const picks = rows * settings.repeatY;
  const aspect = ends / picks; // keeps every crossing square

  const layers = useMemo(() => weaveLayers(draft, settings, palette), [draft, settings, palette]);
  const points = countPoints(layers);
  const tooMany = points > MAX_POINTS;

  function edit(next: Draft) {
    setDraft(next);
    say('');
  }

  const flip = (col: number, row: number) => edit(toggle(draft, col, row));

  /** A click on the cloth at (x, y) in 0–1 flips that crossing in the draft. */
  const flipAt = (x: number, y: number) => flip(Math.floor(x * ends) % cols, Math.floor(y * picks) % rows);

  const main = (
    <>
      <Toolbar
        draft={draft}
        settings={settings}
        palette={palette}
        slot={slot}
        onDraft={edit}
        onSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
        onSlot={setSlot}
      />

      <MarkerPicker active={palette[slot]} onPick={(m) => setPalette((p) => p.map((old, i) => (i === slot ? m : old)))} />

      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="bg-white outline outline-ink" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
          <ClothCanvas layers={layers} onClick={flipAt} />
        </div>
      </div>

      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${tooMany ? 'text-accent' : 'text-sub'}`}>
        {ends} warps × {picks} wefts · {points.toLocaleString()} points ·{' '}
        {tooMany ? 'too many, use fewer repeats' : 'click a crossing to swap which thread is on top'}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Draft" meta={`${cols}×${rows}`} />
      <div className="flex flex-col gap-2 p-3 wide:border-b wide:border-rule-soft">
        <DraftGrid
          draft={draft}
          palette={palette}
          onCell={flip}
          onColor={(thread, index) => edit(cycleColor(draft, thread, index))}
        />
        <p className="m-0 text-note text-sub">
          Black: warp on top · White: weft on top. Click a colour chip (top: warp, left: weft) to change its colour A → B → C.
        </p>
      </div>
    </>
  );

  function payload() {
    if (tooMany) return `Too detailed to send (${points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Use fewer repeats.`;
    return { layers, aspect };
  }

  return { main, side, payload };
}

export const weaveMode: ModeModule = {
  tabs: [{ id: 'weave', label: 'Weave' }],
  use: useWeaveMode,
};

// ── Pieces of the tab ────────────────────────────────────────────────

/** Buttons and sliders above the cloth. */
function Toolbar({ draft, settings, palette, slot, onDraft, onSettings, onSlot }: {
  draft: Draft;
  settings: WeaveSettings;
  palette: number[];
  slot: number;
  onDraft: (draft: Draft) => void;
  onSettings: (patch: Partial<WeaveSettings>) => void;
  onSlot: (slot: number) => void;
}) {
  const cols = draft.cells[0].length;
  const rows = draft.cells.length;
  const clear = () => onDraft({ ...draft, cells: draft.cells.map((line) => line.map(() => false)) });
  const invert = () => onDraft({ ...draft, cells: draft.cells.map((line) => line.map((up) => !up)) });

  return (
    <div className="flex shrink-0 flex-col gap-2 border-b border-rule-soft px-2.5 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button onClick={clear}>Clear</Button>
        <Button onClick={invert}>Invert</Button>
        {/* which colour slot the marker row below changes */}
        <div className="flex" role="group" aria-label="Colour slot">
          {SLOTS.map((name, i) => (
            <Button
              key={name}
              filled={slot === i}
              aria-pressed={slot === i}
              onClick={() => onSlot(i)}
              className={`gap-1.5 ${i > 0 ? 'rounded-l-none' : ''} ${i < SLOTS.length - 1 ? 'rounded-r-none border-r-0' : ''}`}
            >
              <Swatch marker={palette[i]} />
              {name}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1 studio:grid-cols-3">
        <Slider label="Columns" value={cols} min={2} max={16} step={1} format={String}
          onChange={(c) => onDraft(resize(draft, c, rows))} />
        <Slider label="Rows" value={rows} min={2} max={16} step={1} format={String}
          onChange={(r) => onDraft(resize(draft, cols, r))} />
        <Slider label="Thread" value={settings.width} min={0.3} max={0.95} step={0.05} format={(v) => `${Math.round(v * 100)}%`}
          onChange={(width) => onSettings({ width })} />
        <Slider label="Fill" value={settings.hatch} min={0} max={10} step={1} format={(v) => (v ? `${v} lines` : 'Off')}
          onChange={(hatch) => onSettings({ hatch })} />
        <Slider label="Repeat ↔" value={settings.repeatX} min={1} max={16} step={1} format={String}
          onChange={(repeatX) => onSettings({ repeatX })} />
        <Slider label="Repeat ↕" value={settings.repeatY} min={1} max={16} step={1} format={String}
          onChange={(repeatY) => onSettings({ repeatY })} />
      </div>
    </div>
  );
}

/** A small dot in a marker's colour. */
function Swatch({ marker }: { marker: number }) {
  const ink = MARKERS[marker] ?? MARKERS[DEFAULT_MARKER];
  return <span aria-hidden="true" className="block size-3 rounded-full border" style={{ background: ink.color, borderColor: ink.outline ?? ink.color }} />;
}

/** The woven cloth, drawn in each layer's marker colour. Reports clicks as (x, y) in 0–1. */
function ClothCanvas({ layers, onClick }: { layers: Layer[]; onClick: (x: number, y: number) => void }) {
  const canvasRef = useCanvas((ctx, w, h) => {
    ctx.lineCap = 'round';
    for (const layer of layers) {
      const ink = MARKERS[layer.marker] ?? MARKERS[DEFAULT_MARKER];
      if (ink.outline) drawLines(ctx, layer, w, h, ink.outline, 2.5); // light inks get a grey edge
      drawLines(ctx, layer, w, h, ink.color, 1.5);
    }
  });

  function handleClick(e: PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    onClick((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  }

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handleClick}
      aria-label="Woven cloth. Click a crossing to swap which thread is on top."
      className="block size-full cursor-pointer"
    />
  );
}

function drawLines(ctx: CanvasRenderingContext2D, layer: Layer, w: number, h: number, color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const stroke of layer.strokes) {
    stroke.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * w, y * h) : ctx.lineTo(x * w, y * h)));
  }
  ctx.stroke();
}

/**
 * The draft as clickable squares (black = warp on top, white = weft on top), with a row of warp
 * colour chips along the top and a column of weft colour chips down the left.
 */
function DraftGrid({ draft, palette, onCell, onColor }: {
  draft: Draft;
  palette: number[];
  onCell: (col: number, row: number) => void;
  onColor: (thread: 'warp' | 'weft', index: number) => void;
}) {
  const { cells, warpColors, weftColors } = draft;
  return (
    <div
      className="grid w-full gap-px"
      style={{ gridTemplateColumns: `repeat(${cells[0].length + 1}, minmax(0, 1fr))` }}
      role="grid"
      aria-label="Weave draft"
    >
      <span aria-hidden="true" />
      {warpColors.map((s, col) => (
        <ColorChip key={`warp-${col}`} slot={s} marker={palette[s]} label={`Warp column ${col + 1}`} onClick={() => onColor('warp', col)} />
      ))}

      {cells.map((line, row) => [
        <ColorChip key={`weft-${row}`} slot={weftColors[row]} marker={palette[weftColors[row]]} label={`Weft row ${row + 1}`} onClick={() => onColor('weft', row)} />,
        ...line.map((warpOnTop, col) => (
          <button
            key={`${row}-${col}`}
            type="button"
            aria-label={`Column ${col + 1}, row ${row + 1}: ${warpOnTop ? 'warp' : 'weft'} on top`}
            aria-pressed={warpOnTop}
            onClick={() => onCell(col, row)}
            className={`aspect-square cursor-pointer outline outline-rule-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
              warpOnTop ? 'bg-ink hover:bg-ink-hover' : 'bg-white hover:bg-hover'
            }`}
          />
        )),
      ])}
    </div>
  );
}

/** One thread's colour: a square in its marker colour with the slot letter. Click for the next slot. */
function ColorChip({ slot, marker, label, onClick }: { slot: number; marker: number; label: string; onClick: () => void }) {
  const ink = MARKERS[marker] ?? MARKERS[DEFAULT_MARKER];
  return (
    <button
      type="button"
      aria-label={`${label}: colour ${SLOTS[slot]} (${ink.name}). Click for the next colour.`}
      onClick={onClick}
      className="flex aspect-square cursor-pointer items-center justify-center rounded-sm border-2 bg-white text-note font-semibold text-ink focus-visible:outline-2 focus-visible:outline-accent"
      style={{ borderColor: ink.outline ?? ink.color }}
    >
      {SLOTS[slot]}
    </button>
  );
}
