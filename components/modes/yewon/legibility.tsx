'use client';
/**
 * Legibility tab: a test sheet with the same samples in Spanish, Chinese and Korean at a ladder of
 * font sizes (mm), drawn the same way for every language. Draw it on the bottle, tick which sizes are
 * readable, and read off the smallest readable size per language. The drawing lives in
 * lib/legibility.ts.
 */
import { useMemo, useState } from 'react';
import { FONTS, LANGUAGES, legibilitySheet, parseSizes, type FontId, type Language, type LegibilitySettings, type StrokeMode } from '@/lib/legibility';
import { MAX_POINTS } from '@/lib/photo';
import { Button } from '../../Button';
import { MarkerPicker } from '../../MarkerPicker';
import { SectionHead } from '../../SectionHead';
import type { ModeContext, ModeModule, ModeView } from '../types';
import { countPoints, LayersCanvas, Segmented, Swatch } from './shared';

// ── Defaults: change these to change what the tab opens with ─────────

const DEFAULT_SETTINGS: LegibilitySettings = {
  // One word each, all meaning "bottle", so the languages are compared on the same idea.
  texts: { sp: 'Botella', zh: '瓶子', ko: '병' },
  enabled: { sp: true, zh: true, ko: true },
  sizes: [4, 6, 8, 10],
  font: 'sans',
  weight: 400,
  stroke: 'centreline',
  labels: true,
  fieldWidth: 110, // mm: half the bottle's circumference where the band sits (π × radius)
};
/** The highest the sheet may be on the bottle (mm) before Grasshopper shrinks it to fit. */
const DEFAULT_MAX_HEIGHT = 90;
/** Marker for the labels, then each language (index into MARKERS: all 7 Black). */
const DEFAULT_PALETTE = [7, ...LANGUAGES.map(() => 7)];
const PARTS = ['Labels', ...LANGUAGES.map((l) => l.name)];

/** Which languages were readable at each size. */
type Result = Record<number, Partial<Record<Language, boolean>>>;

// ── The tab ──────────────────────────────────────────────────────────

function useLegibilityMode({ say }: ModeContext): ModeView {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [sizesText, setSizesText] = useState(DEFAULT_SETTINGS.sizes.join(', '));
  const [maxHeight, setMaxHeight] = useState(DEFAULT_MAX_HEIGHT);
  const [palette, setPalette] = useState(DEFAULT_PALETTE);
  const [slot, setSlot] = useState(1); // whose colour the MarkerPicker sets
  const [results, setResults] = useState<Result>({});

  const sheet = useMemo(() => legibilitySheet(settings, palette), [settings, palette]);
  const aspect = sheet.width / sheet.height;
  const points = countPoints(sheet.layers);
  const tooMany = points > MAX_POINTS;
  const tooTall = sheet.height > maxHeight;
  const tooWide = sheet.needed > settings.fieldWidth;

  const update = (patch: Partial<LegibilitySettings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    say('');
  };

  const smallest = (language: Language) => settings.sizes.find((size) => results[size]?.[language]);
  const tick = (size: number, language: Language) =>
    setResults((r) => ({ ...r, [size]: { ...r[size], [language]: !r[size]?.[language] } }));
  const setText = (language: Language, text: string) => update({ texts: { ...settings.texts, [language]: text } });
  const toggleLanguage = (language: Language) => update({ enabled: { ...settings.enabled, [language]: !settings.enabled[language] } });
  /** The languages on the sheet right now, in column order. */
  const shown = LANGUAGES.filter((l) => settings.enabled[l.id]);

  async function copyResults() {
    const rows = settings.sizes.map((size) => [size, ...shown.map((l) => (results[size]?.[l.id] ? 'yes' : 'no'))].join('\t'));
    const header = ['size (mm)', ...shown.map((l) => `${l.name} "${settings.texts[l.id]}"`)].join('\t');
    const text = [header, ...rows,
      `font: ${settings.font} ${settings.weight}, ${settings.stroke}, field ${settings.fieldWidth} mm`].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      say('Results copied. Paste them into your notes or a spreadsheet.');
    } catch {
      say('Could not copy. Select the table and copy it by hand.', true);
    }
  }

  const main = (
    <>
      <div className="flex shrink-0 flex-col gap-2 border-b border-rule-soft px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {LANGUAGES.map((l) => (
            <LanguageField
              key={l.id}
              label={l.name}
              on={settings.enabled[l.id]}
              onToggle={() => toggleLanguage(l.id)}
              value={settings.texts[l.id]}
              onChange={(text) => setText(l.id, text)}
            />
          ))}
          <TextField
            label="Sizes (mm)"
            value={sizesText}
            width="w-36"
            onChange={(text) => {
              setSizesText(text);
              const sizes = parseSizes(text);
              if (sizes.length) update({ sizes });
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Segmented label="Font" value={settings.font} onChange={(font: FontId) => update({ font })} items={FONTS.map((f) => ({ id: f.id, label: f.label }))} />
          <Segmented label="Weight" value={settings.weight} onChange={(weight) => update({ weight })} items={[{ id: 400 as const, label: 'Regular' }, { id: 700 as const, label: 'Bold' }]} />
          <Segmented
            label="Stroke"
            value={settings.stroke}
            onChange={(stroke: StrokeMode) => update({ stroke })}
            items={[{ id: 'centreline' as const, label: 'Centreline' }, { id: 'outline' as const, label: 'Outline' }]}
          />
          <Button filled={settings.labels} aria-pressed={settings.labels} onClick={() => update({ labels: !settings.labels })}>Labels</Button>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <NumberField label="Field width (mm)" value={settings.fieldWidth} min={40} max={400} onChange={(fieldWidth) => update({ fieldWidth })} />
          <NumberField label="Max height (mm)" value={maxHeight} min={10} max={400} onChange={setMaxHeight} />
          <Segmented
            label="Colour for"
            value={slot}
            onChange={setSlot}
            items={PARTS.map((name, i) => ({ id: i, label: <><Swatch marker={palette[i]} />{name}</> }))}
          />
        </div>
      </div>

      <MarkerPicker active={palette[slot]} onPick={(m) => setPalette((p) => p.map((old, i) => (i === slot ? m : old)))} />

      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="bg-white outline outline-ink" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
          <LayersCanvas layers={sheet.layers} label="Legibility test sheet" />
        </div>
      </div>

      <p className={`m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note ${tooMany || tooTall || tooWide ? 'text-accent' : 'text-sub'}`}>
        Sheet {Math.round(sheet.width)} × {Math.round(sheet.height)} mm · {points.toLocaleString()} points
        {tooTall && ` — taller than ${maxHeight} mm: the bottle will shrink it, so sizes won't be true. Use fewer sizes.`}
        {tooWide && ` — the rows need ${Math.round(sheet.needed)} mm but the field is ${settings.fieldWidth} mm: the bottle will shrink it, so sizes won't be true. Shorten the samples or drop the largest size.`}
        {tooMany && ' — too many points'}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Results" meta="tick what you can read" />
      <div className="flex flex-col gap-2 p-3 wide:border-b wide:border-rule-soft">
        <table className="w-full border-collapse text-note">
          <thead>
            <tr className="text-left text-sub">
              <th className="py-1 font-normal">Size</th>
              {shown.map((l) => <th key={l.id} className="py-1 font-normal">{l.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {settings.sizes.map((size) => (
              <tr key={size} className="border-t border-rule-soft">
                <td className="py-1 text-ink tabular-nums">{size} mm</td>
                {shown.map((l) => (
                  <td key={l.id} className="py-1">
                    <input
                      type="checkbox"
                      checked={!!results[size]?.[l.id]}
                      onChange={() => tick(size, l.id)}
                      aria-label={`${l.name} readable at ${size} mm`}
                      className="size-4 cursor-pointer accent-ink"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="m-0 text-note text-ink">
          Smallest readable:{' '}
          {shown.map((l, i) => (
            <span key={l.id}>
              {i > 0 && ' · '}
              {l.name} <b>{smallest(l.id) ? `${smallest(l.id)} mm` : '—'}</b>
            </span>
          ))}
        </p>
        <div className="flex gap-1.5">
          <Button onClick={copyResults}>Copy results</Button>
          <Button onClick={() => setResults({})} disabled={!Object.keys(results).length}>Clear</Button>
        </div>
        <p className="m-0 text-note text-sub">
          Size is the font size (em height). Measure Field width on the bottle: half its circumference where the band sits.
          Results stay only while this page is open.
        </p>
      </div>
    </>
  );

  function payload() {
    if (!sheet.layers.length) return 'Type a sample in at least one language.';
    if (tooMany) return `Too detailed to send (${points.toLocaleString()} points, max ${MAX_POINTS.toLocaleString()}). Use fewer sizes or shorter text.`;
    return { layers: sheet.layers, aspect };
  }

  return { main, side, payload };
}

export const legibilityMode: ModeModule = {
  tabs: [{ id: 'legibility', label: 'Legibility' }],
  use: useLegibilityMode,
};

// ── Pieces of the tab ────────────────────────────────────────────────

/** A language's on/off checkbox and its sample text. */
function LanguageField({ label, on, onToggle, value, onChange }: {
  label: string;
  on: boolean;
  onToggle: () => void;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center gap-1.5 text-ui text-ink">
      <label className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
        <input type="checkbox" checked={on} onChange={onToggle} className="size-4 cursor-pointer accent-ink" />
        {label}
      </label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={!on}
        maxLength={24}
        aria-label={`${label} sample`}
        className="h-9 w-24 rounded-md border border-ink bg-white px-2 text-ui text-ink disabled:opacity-30 studio:h-8"
      />
    </div>
  );
}

function TextField({ label, value, onChange, width }: { label: string; value: string; onChange: (v: string) => void; width: string }) {
  return (
    <label className="flex items-center gap-1.5 text-ui text-ink">
      <span className="whitespace-nowrap">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={24}
        className={`h-9 ${width} rounded-md border border-ink bg-white px-2 text-ui text-ink studio:h-8`}
      />
    </label>
  );
}

function NumberField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-ui text-ink">
      <span className="whitespace-nowrap">{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v >= min && v <= max) onChange(v);
        }}
        className="h-9 w-20 rounded-md border border-ink bg-white px-2 text-ui text-ink tabular-nums studio:h-8"
      />
    </label>
  );
}
