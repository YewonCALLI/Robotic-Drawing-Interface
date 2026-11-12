import type { Layer } from '@/lib/layers';
import type { Preset } from '@/lib/patterns';
import { Tile } from './Tile';

export type LayerTool = 'select' | 'add' | 'erase';

type Props = {
  layers: Layer[];
  library: Preset[];
  selectedId: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onReset: () => void;
  onDelete: () => void;
  tool: LayerTool;
  onToolChange: (t: LayerTool) => void;
  brush: number;
  onBrushChange: (v: number) => void;
  tiles: number;
  onTilesChange: (v: number) => void;
};

const TOOLS: { id: LayerTool; label: string }[] = [
  { id: 'select', label: 'Pick' },
  { id: 'add', label: 'Brush +' },
  { id: 'erase', label: 'Brush −' },
];

export function LayerPanel(props: Props) {
  const { layers, library, selectedId, onSelect, onNew, onReset, onDelete, tool, onToolChange, brush, onBrushChange, tiles, onTilesChange } = props;
  const isBackground = selectedId === layers[0]?.id;

  return (
    <>
      <div className="layer-list">
        {layers.map((l) => {
          const preset = library.find((p) => p.id === l.preset);
          return (
            <button key={l.id} className={'layer-row' + (l.id === selectedId ? ' on' : '')} onClick={() => onSelect(l.id)}>
              <span className="layer-swatch">{preset && <Tile preset={preset} />}</span>
              <span className="layer-name">{l.name}</span>
              <span className="layer-preset">{preset?.name ?? '—'}</span>
            </button>
          );
        })}
      </div>
      <div className="btn-row">
        <button onClick={onNew}>New object</button>
        <button onClick={onReset} disabled={isBackground}>
          Reset
        </button>
        <button onClick={onDelete} disabled={isBackground}>
          Delete
        </button>
      </div>
      <div className="btn-row">
        {TOOLS.map((t) => (
          <button key={t.id} className={tool === t.id ? 'fill' : ''} onClick={() => onToolChange(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="section-body sliders">
        <label className="slider-row">
          <span>Brush</span>
          <input type="range" min={2} max={80} step={1} value={brush} onChange={(e) => onBrushChange(Number(e.target.value))} />
          <output>{brush}px</output>
        </label>
        <label className="slider-row">
          <span>Tiles</span>
          <input type="range" min={1} max={16} step={1} value={tiles} onChange={(e) => onTilesChange(Number(e.target.value))} />
          <output>{tiles}</output>
        </label>
      </div>
    </>
  );
}
