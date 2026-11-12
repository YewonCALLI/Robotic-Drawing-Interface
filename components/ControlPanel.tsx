import type { ReactNode } from 'react';
import type { GridSize, ToneSettings } from '@/lib/composition';
import type { Mode } from '@/lib/project';
import type { Preset } from '@/lib/patterns';
import { Tile } from './Tile';

const LAYOUTS: [number, number][] = [[2, 2], [3, 3], [4, 3], [6, 4]];

const SLIDERS: { key: keyof ToneSettings; label: string; min: number; max: number; step: number; suffix: string }[] = [
  { key: 'spacing', label: 'Spacing', min: 3, max: 22, step: 1, suffix: 'px' },
  { key: 'weight', label: 'Stroke', min: 0.5, max: 3, step: 0.1, suffix: '' },
  { key: 'contrast', label: 'Tone', min: 0.3, max: 3, step: 0.1, suffix: '' },
  { key: 'threshold', label: 'Cutoff', min: 50, max: 255, step: 1, suffix: '' },
  { key: 'imageOpacity', label: 'Source', min: 0, max: 100, step: 1, suffix: '%' },
];

export type ExportFormat = 'png' | 'svg';

export const EXPORT_SIZES = [
  { value: 1024, label: '1024 px' },
  { value: 2048, label: '2048 px' },
  { value: 4096, label: '4096 px' },
];

type Props = {
  mode: Mode;
  onModeChange: (m: Mode) => void;
  /** Replaces the grid controls in layers mode. */
  layerSection: ReactNode;
  /** What Apply / Rotate act on, e.g. "2 selected" or "Object 1". */
  targetLabel: string;
  canApply: boolean;
  onClearPattern?: () => void;
  grid: GridSize;
  onGridChange: (cols: number, rows: number) => void;
  onSelectAll: () => void;
  chosen: Preset;
  onApply: () => void;
  onEditSource: () => void;
  tone: ToneSettings;
  onToneChange: (key: keyof ToneSettings, value: number) => void;
  onRotate: () => void;
  exportSize: number;
  onExportSizeChange: (size: number) => void;
  exportFormat: ExportFormat;
  onExportFormatChange: (f: ExportFormat) => void;
};

export function ControlPanel(props: Props) {
  const { mode, onModeChange, layerSection, targetLabel, canApply, onClearPattern, grid, onGridChange, onSelectAll, chosen, onApply, onEditSource, tone, onToneChange, onRotate, exportSize, onExportSizeChange, exportFormat, onExportFormatChange } = props;

  return (
    <aside className="col col-right">
      <div className="section-head">
        <h2>Layout</h2>
        {mode === 'grid' && (
          <span>
            {grid.cols} × {grid.rows}
          </span>
        )}
      </div>
      <div className="btn-row">
        <button className={mode === 'grid' ? 'fill' : ''} onClick={() => onModeChange('grid')}>
          Grid
        </button>
        <button className={mode === 'layers' ? 'fill' : ''} onClick={() => onModeChange('layers')}>
          Layers
        </button>
      </div>
      {mode === 'layers' ? (
        layerSection
      ) : (
        <>
      <div className="section-body">
        <div className="layout-options">
          {LAYOUTS.map(([c, r]) => (
            <button
              key={c + 'x' + r}
              className={grid.cols === c && grid.rows === r ? 'on' : ''}
              onClick={() => onGridChange(c, r)}
              title={`${c} columns, ${r} rows`}
            >
              <div style={{ gridTemplateColumns: `repeat(${c},1fr)` }}>
                {Array.from({ length: c * r }, (_, i) => <i key={i} />)}
              </div>
            </button>
          ))}
        </div>
      </div>
      <div className="btn-row">
        <button onClick={onSelectAll}>Select all</button>
      </div>
        </>
      )}

      <div className="section-head">
        <h2>Pattern</h2>
        <span>{targetLabel}</span>
      </div>
      <div className="section-body chosen">
        <span className="chosen-art">
          <Tile preset={chosen} />
        </span>
        <span className="chosen-name">{chosen.name}</span>
      </div>
      <div className="btn-row">
        <button className="fill" disabled={!canApply} onClick={onApply}>
          Apply
        </button>
        {onClearPattern && (
          <button disabled={!canApply} onClick={onClearPattern}>
            Clear
          </button>
        )}
        <button onClick={onEditSource}>Edit code</button>
      </div>

      <div className="section-head">
        <h2>Tone</h2>
      </div>
      <div className="section-body sliders">
        {SLIDERS.map((s) => (
          <label key={s.key} className="slider-row">
            <span>{s.label}</span>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={tone[s.key]}
              onChange={(e) => onToneChange(s.key, Number(e.target.value))}
            />
            <output>
              {tone[s.key]}
              {s.suffix}
            </output>
          </label>
        ))}
      </div>
      <div className="btn-row">
        <button disabled={!canApply} onClick={onRotate}>Rotate 45°</button>
      </div>

      <div className="section-head">
        <h2>Export</h2>
      </div>
      <div className="btn-row">
        <button className={exportFormat === 'png' ? 'fill' : ''} onClick={() => onExportFormatChange('png')}>
          PNG
        </button>
        <button className={exportFormat === 'svg' ? 'fill' : ''} onClick={() => onExportFormatChange('svg')}>
          SVG
        </button>
      </div>
      <div className="section-body">
        <label className="slider-row">
          <span>Size</span>
          <select value={exportSize} onChange={(e) => onExportSizeChange(Number(e.target.value))}>
            {EXPORT_SIZES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </aside>
  );
}
