'use client';
/**
 * L-system tab. An axiom of A and B is rewritten by two rules, one generation per row; each
 * symbol's cell splits evenly among the symbols it becomes, so rows nest. A and B cells are
 * filled with hatching in their own colours. The rules live in lib/lsystem.ts.
 */
import { useMemo, useState } from 'react';
import { clean, derive, lsystemLayers, PRESETS, SYMBOLS, type LSettings, type Rules } from '@/lib/lsystem';
import { MAX_POINTS } from '@/lib/photo';
import { Button } from '../../Button';
import { MarkerPicker } from '../../MarkerPicker';
import { SectionHead } from '../../SectionHead';
import { Slider } from '../../Slider';
import type { ModeContext, ModeModule, ModeView } from '../types';
import { countPoints, LayersCanvas, Segmented, Swatch } from './shared';

// ── Defaults: change these to change what the tab opens with ─────────

const DEFAULT_PRESET = PRESETS[0];
const DEFAULT_SETTINGS: LSettings = { generations: 4, gap: 0.006, hatch: { A: true, B: false }, outline: true, growUp: true };
/** Marker for A, B and the outlines (index into MARKERS: 5 Blue, 7 Black, 7 Black). */
const DEFAULT_PALETTE: [number, number, number] = [5, 7, 7];
const SLOTS = ['A', 'B', 'Edge'];
/** Longest axiom or rule a person can type. */
const MAX_RULE = 4;

// ── The tab ──────────────────────────────────────────────────────────

function useLSystemMode({ say }: ModeContext): ModeView {
  const [axiom, setAxiom] = useState(DEFAULT_PRESET.axiom);
  const [rules, setRules] = useState<Rules>(DEFAULT_PRESET.rules);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [palette, setPalette] = useState(DEFAULT_PALETTE);
  const [slot, setSlot] = useState(0); // whose colour the MarkerPicker sets

  const layers = useMemo(() => (axiom ? lsystemLayers(axiom, rules, settings, palette) : []), [axiom, rules, settings, palette]);
  const rows = useMemo(() => (axiom ? derive(axiom, rules, settings.generations) : []), [axiom, rules, settings.generations]);
  const points = countPoints(layers);
  const tooMany = points > MAX_POINTS;
  const preset = PRESETS.find((p) => p.axiom === axiom && p.rules.A === rules.A && p.rules.B === rules.B)?.id;

  const update = (patch: Partial<LSettings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    say('');
  };

  function choose(id: string) {
    const p = PRESETS.find((q) => q.id === id);
    if (!p) return;
    setAxiom(p.axiom);
    setRules(p.rules);
    say('');
  }

  const main = (
    <>
      <div className="flex shrink-0 flex-col gap-2 border-b border-rule-soft px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <RuleInput label="Axiom" value={axiom} onChange={(v) => setAxiom(clean(v, MAX_RULE))} />
          {SYMBOLS.map((sym) => (
            <RuleInput key={sym} label={`${sym} →`} value={rules[sym]} onChange={(v) => setRules((r) => ({ ...r, [sym]: clean(v, MAX_RULE) }))} />
          ))}
          <Segmented label="Preset" value={preset ?? ''} onChange={choose} items={PRESETS.map((p) => ({ id: p.id, label: p.label }))} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {SYMBOLS.map((sym) => (
            <Button key={sym} filled={settings.hatch[sym]} aria-pressed={settings.hatch[sym]} onClick={() => update({ hatch: { ...settings.hatch, [sym]: !settings.hatch[sym] } })}>
              Fill {sym}
            </Button>
          ))}
          <Button filled={settings.outline} aria-pressed={settings.outline} onClick={() => update({ outline: !settings.outline })}>Edges</Button>
          <Button onClick={() => update({ growUp: !settings.growUp })}>{settings.growUp ? 'Grows up ↑' : 'Grows down ↓'}</Button>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <Slider label="Generations" value={settings.generations} min={1} max={9} step={1} format={String} onChange={(generations) => update({ generations })} />
          <Slider label="Hatch" value={settings.gap} min={0.003} max={0.02} step={0.001} format={(v) => `${Math.round(1 / v)} lines`} onChange={(gap) => update({ gap })} />
        </div>
        <Segmented
          label="Colour for"
          value={slot}
          onChange={setSlot}
          items={SLOTS.map((name, i) => ({ id: i, label: <><Swatch marker={palette[i]} />{name}</> }))}
        />
      </div>

      <MarkerPicker active={palette[slot]} onPick={(m) => setPalette((p) => p.map((old, i) => (i === slot ? m : old)) as [number, number, number])} />

      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="aspect-square w-[min(100cqw,100cqh)] bg-white outline outline-ink">
          <LayersCanvas layers={layers} label="L-system pattern" />
        </div>
      </div>

      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${tooMany ? 'text-accent' : 'text-sub'}`}>
        {rows.length} rows · {layers.reduce((n, l) => n + l.strokes.length, 0).toLocaleString()} lines · {points.toLocaleString()} points
        {tooMany && ' — too many, use fewer hatch lines'}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Derivation" meta={`${axiom || '—'} · A→${rules.A || 'A'} · B→${rules.B || 'B'}`} />
      <div className="flex flex-col gap-2 p-3 wide:border-b wide:border-rule-soft">
        <ol className="m-0 flex list-none flex-col gap-0.5 p-0 font-mono text-note">
          {rows.map((row, g) => (
            <li key={g} className="flex gap-2">
              <span className="w-5 shrink-0 text-right text-sub">{g}</span>
              <span className="truncate text-ink">
                {[...row.slice(0, 48)].map((ch, i) => (
                  <span key={i} className={ch === 'A' ? 'font-bold' : 'text-sub'}>{ch}</span>
                ))}
                {row.length > 48 && <span className="text-sub">… ({row.length})</span>}
              </span>
            </li>
          ))}
        </ol>
        <p className="m-0 text-note text-sub">
          Row 0 is the axiom. Each row rewrites every symbol with its rule; a cell splits evenly among the symbols it becomes.
        </p>
      </div>
    </>
  );

  function payload() {
    if (!layers.length) return 'Give an axiom and turn on Fill or Edges.';
    if (tooMany) return `Too detailed to send (${points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Use fewer hatch lines.`;
    return { layers, aspect: 1 };
  }

  return { main, side, payload };
}

export const lsystemMode: ModeModule = {
  tabs: [{ id: 'lsystem', label: 'L-system' }],
  use: useLSystemMode,
};

// ── Pieces of the tab ────────────────────────────────────────────────

function RuleInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-ui text-ink">
      <span className="whitespace-nowrap">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        className="h-9 w-16 rounded-md border border-ink bg-white px-2 font-mono text-ui uppercase text-ink studio:h-8"
      />
    </label>
  );
}
