'use client';
/**
 * Tile tab: a two-rule shape grammar on hexagonal cells. Every cell holds a Y (rule Y) or a Y
 * turned 60° (rule Y′); arms that reach the same corner join into lines. Lines from rule Y use
 * colour A and lines from Y′ colour B, so the drawing shows which rule each cell used.
 * The rules live in lib/tile.ts.
 */
import { useMemo, useState, type PointerEvent } from 'react';
import { useCanvas } from '@/hooks/useCanvas';
import { DEFAULT_MARKER, MARKERS } from '@/lib/pattern';
import { MAX_POINTS } from '@/lib/photo';
import { arm, baseRule, type ArmShape, cellAt, corner, hexGrid, LAYOUTS, RULES, tileLayers, type Cell, type Layout, type Rule } from '@/lib/tile';
import { Button } from '../../Button';
import { MarkerPicker } from '../../MarkerPicker';
import { SectionHead } from '../../SectionHead';
import { Slider } from '../../Slider';
import type { ModeContext, ModeModule, ModeView } from '../types';
import { countPoints, drawLayers, Segmented, Swatch } from './shared';

// ── Defaults: change these to change what the tab opens with ─────────

/** Width ÷ height of the field on the bottle. */
const ASPECT = 1.5;
const DEFAULT_COLUMNS = 10;
/** Arm shape: a curved sweep. */
const DEFAULT_SHAPE: ArmShape = { bend: 0.4, curve: true };
/** Marker for rule Y and rule Y′ (index into MARKERS: 6 Green, 1 Gold). */
const DEFAULT_PALETTE: [number, number] = [6, 1];

const keyOf = (cell: Cell) => `${cell.col},${cell.row}`;

// ── The tab ──────────────────────────────────────────────────────────

function useTileMode({ say }: ModeContext): ModeView {
  const [layout, setLayout] = useState<Layout>('all');
  const [seed, setSeed] = useState(1);
  const [flipped, setFlipped] = useState<Set<string>>(new Set()); // cells clicked away from the layout
  const [columns, setColumns] = useState(DEFAULT_COLUMNS);
  const [shape, setShape] = useState(DEFAULT_SHAPE);
  const [palette, setPalette] = useState(DEFAULT_PALETTE);
  const [rule, setRule] = useState<Rule>(0); // whose colour the MarkerPicker sets

  const { size, cells } = useMemo(() => hexGrid(columns, ASPECT), [columns]);

  /** A cell's rule: the layout's choice, swapped if the cell was clicked. */
  const ruleOf = (cell: Cell): Rule => (baseRule(layout, cell.col, cell.row, seed) ^ (flipped.has(keyOf(cell)) ? 1 : 0)) as Rule;

  // eslint-disable-next-line react-hooks/exhaustive-deps -- ruleOf only reads layout, seed and flipped
  const layers = useMemo(() => tileLayers(cells, size, ruleOf, shape, palette, ASPECT), [cells, size, layout, seed, flipped, shape, palette]);
  const points = countPoints(layers);
  const tooMany = points > MAX_POINTS;

  function choose(next: Layout) {
    setLayout(next);
    if (next === 'random') setSeed((s) => s + 1); // pressing Random again gives a new draw
    setFlipped(new Set());
    say('');
  }

  function clickAt(x: number, y: number) {
    const cell = cellAt(cells, x * ASPECT, y);
    if (!cell) return;
    setFlipped((set) => {
      const next = new Set(set);
      if (!next.delete(keyOf(cell))) next.add(keyOf(cell));
      return next;
    });
    say('');
  }

  const main = (
    <>
      <div className="flex shrink-0 flex-col gap-2 border-b border-rule-soft px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* not Segmented: Random stays pressable to roll again */}
          <div className="flex" role="group" aria-label="Layout">
            {LAYOUTS.map((l, i) => (
              <Button
                key={l.id}
                filled={layout === l.id}
                aria-pressed={layout === l.id}
                onClick={() => choose(l.id)}
                className={`${i > 0 ? 'rounded-l-none' : ''} ${i < LAYOUTS.length - 1 ? 'rounded-r-none border-r-0' : ''}`}
              >
                {l.label}
              </Button>
            ))}
          </div>
          <Button filled={shape.curve} aria-pressed={shape.curve} onClick={() => setShape((a) => ({ ...a, curve: !a.curve }))}>
            Curve
          </Button>
          <Segmented
            label="Colour for"
            value={rule}
            onChange={setRule}
            items={RULES.map((r) => ({ id: r.rule, label: <><Swatch marker={palette[r.rule]} />{r.name}</> }))}
          />
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <Slider label="Cells" value={columns} min={4} max={24} step={1} format={(v) => `${v} across`} onChange={setColumns} />
          <Slider label="Bend" value={shape.bend} min={-0.8} max={0.8} step={0.05} format={(v) => v.toFixed(2)}
            onChange={(bend) => setShape((a) => ({ ...a, bend }))} />
        </div>
      </div>

      <MarkerPicker
        active={palette[rule]}
        onPick={(m) => setPalette((p) => (rule === 0 ? [m, p[1]] : [p[0], m]))}
      />

      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="bg-white outline outline-ink" style={{ aspectRatio: ASPECT, width: `min(100cqw, calc(100cqh * ${ASPECT}))` }}>
          <TileCanvas cells={cells} size={size} layers={layers} onClick={clickAt} />
        </div>
      </div>

      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${tooMany ? 'text-accent' : 'text-sub'}`}>
        {layers.reduce((n, l) => n + l.strokes.length, 0).toLocaleString()} lines · {points.toLocaleString()} points ·{' '}
        {tooMany ? 'too many, use fewer cells' : 'click a cell to swap Y ↔ Y′'}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Rules" />
      <div className="flex flex-col gap-3 p-3 wide:border-b wide:border-rule-soft">
        <div className="grid grid-cols-2 gap-2">
          {RULES.map((r) => (
            <figure key={r.rule} className="m-0 flex flex-col items-center gap-1">
              <RuleCard rule={r.rule} shape={shape} marker={palette[r.rule]} />
              <figcaption className="text-note text-ink">
                <b>{r.name}</b> <span className="text-sub">corners {r.corners.join(', ')}</span>
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="m-0 text-note text-sub">
          Every cell gets Y or Y′. Each corner is shared by three cells, so arms that meet at a corner join into one line.
          Arm shape: Bend turns every arm aside, Curve sweeps it as one smooth curve.
        </p>
      </div>
    </>
  );

  function payload() {
    if (tooMany) return `Too detailed to send (${points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Use fewer cells.`;
    return { layers, aspect: ASPECT };
  }

  return { main, side, payload };
}

export const tileMode: ModeModule = {
  tabs: [{ id: 'tile', label: 'Tile' }],
  use: useTileMode,
};

// ── Pieces of the tab ────────────────────────────────────────────────

/** The cloth of tiles over faint hexagon guides (guides are not sent). Reports clicks as 0–1. */
function TileCanvas({ cells, size, layers, onClick }: {
  cells: Cell[];
  size: number;
  layers: ReturnType<typeof tileLayers>;
  onClick: (x: number, y: number) => void;
}) {
  const canvasRef = useCanvas((ctx, w, h) => {
    const scale = h; // field is ASPECT wide and 1 high
    ctx.strokeStyle = '#e4e4e4';
    ctx.lineWidth = 1;
    for (const cell of cells) {
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) {
        const [x, y] = corner(cell.center, size, k % 6);
        if (k === 0) ctx.moveTo(x * scale, y * scale);
        else ctx.lineTo(x * scale, y * scale);
      }
      ctx.stroke();
    }
    drawLayers(ctx, layers, w, h);
  });

  function handleClick(e: PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    onClick((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  }

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handleClick}
      aria-label="Tile pattern. Click a cell to swap its rule."
      className="block size-full cursor-pointer"
    />
  );
}

/** One rule drawn on a single hexagon: the left-hand side of the rule turned into its result. */
function RuleCard({ rule, shape, marker }: { rule: Rule; shape: ArmShape; marker: number }) {
  const ink = MARKERS[marker] ?? MARKERS[DEFAULT_MARKER];
  const center: [number, number] = [50, 50];
  const hexagon = Array.from({ length: 6 }, (_, k) => corner(center, 40, k).join(',')).join(' ');
  return (
    <svg viewBox="0 0 100 100" className="block w-full max-w-28" aria-hidden="true">
      <polygon points={hexagon} fill="#fff" stroke="#d1d1d1" strokeWidth="1.5" />
      {RULES[rule].corners.map((k) => (
        <polyline
          key={k}
          points={arm(center, 40, k, shape).map((p) => p.join(',')).join(' ')}
          fill="none"
          stroke={ink.outline ?? ink.color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {Array.from({ length: 6 }, (_, k) => {
        const [x, y] = corner(center, 47, k);
        return <text key={k} x={x} y={y + 3} textAnchor="middle" fontSize="9" fill="#9a9a9a">{k}</text>;
      })}
    </svg>
  );
}
