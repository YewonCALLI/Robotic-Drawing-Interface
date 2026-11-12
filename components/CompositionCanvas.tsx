import type { PointerEvent, RefObject } from 'react';
import { Eye, EyeOff, Grid2X2, Undo2 } from 'lucide-react';
import type { Cell, GridSize } from '@/lib/composition';
import type { Mode } from '@/lib/project';

type Props = {
  mode: Mode;
  overlayRef: RefObject<HTMLCanvasElement | null>;
  onLayerPointer: { down: (e: PointerEvent<HTMLCanvasElement>) => void; move: (e: PointerEvent<HTMLCanvasElement>) => void; up: (e: PointerEvent<HTMLCanvasElement>) => void };
  /** Model loading / analysing message shown in the toolbar. */
  modelStatus: string;
  cursor: string;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  aspect: number;
  cells: Cell[];
  grid: GridSize;
  selected: number[];
  onSelect: (index: number, additive: boolean) => void;
  sourceView: boolean;
  onSourceViewChange: (v: boolean) => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  canUndo: boolean;
  onUndo: () => void;
  onDropFile: (file?: File) => void;
  status: string;
};

export function CompositionCanvas(props: Props) {
  const { mode, overlayRef, onLayerPointer, modelStatus, cursor, canvasRef, aspect, cells, grid, selected, onSelect, sourceView, onSourceViewChange, showGrid, onToggleGrid, canUndo, onUndo, onDropFile, status } = props;

  return (
    <section className="col col-center">
      <div className="toolbar">
        <div className="topbar-group">
          <button className={'btn' + (!sourceView ? ' on' : '')} onClick={() => onSourceViewChange(false)}>
            Composition
          </button>
          <button className={'btn' + (sourceView ? ' on' : '')} onClick={() => onSourceViewChange(true)}>
            Source
          </button>
        </div>
        <div className="topbar-group">
          {modelStatus && <span className="model-status">{modelStatus}</span>}
          {mode === 'grid' ? (
            <>
          <button className="btn icon" title="Undo" disabled={!canUndo} onClick={onUndo}>
            <Undo2 size={14} />
          </button>
          <button title="Show region boundaries" className={'btn icon' + (showGrid ? ' on' : '')} onClick={onToggleGrid}>
            <Grid2X2 size={14} />
          </button>
            </>
          ) : (
            <button title="Show layer overlay" className={'btn icon' + (showGrid ? ' on' : '')} onClick={onToggleGrid}>
              {showGrid ? <Eye size={14} /> : <EyeOff size={14} />}
            </button>
          )}
        </div>
      </div>

      <div
        className="stage"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onDropFile(e.dataTransfer.files[0]);
        }}
      >
        <div className="artwork" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
          <canvas ref={canvasRef} aria-label="Pattern composition preview" />
          {mode === 'layers' && (
            <canvas
              ref={overlayRef}
              className="overlay"
              style={{ opacity: showGrid ? 1 : 0, cursor }}
              onPointerDown={onLayerPointer.down}
              onPointerMove={onLayerPointer.move}
              onPointerUp={onLayerPointer.up}
              onPointerCancel={onLayerPointer.up}
            />
          )}
          {mode === 'grid' && !sourceView && (
            <div
              className={'regions ' + (showGrid ? 'grid-visible' : '')}
              style={{ gridTemplateColumns: `repeat(${grid.cols},1fr)`, gridTemplateRows: `repeat(${grid.rows},1fr)` }}
            >
              {cells.map((_, i) => {
                const isSelected = selected.includes(i);
                return (
                  <button
                    key={i}
                    aria-label={`Select region ${i + 1}`}
                    className={isSelected ? 'region-selected' : ''}
                    onClick={(e) => onSelect(i, e.shiftKey)}
                  >
                    {showGrid && <span>{String(i + 1).padStart(2, '0')}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {status && (
        <div className="statusbar" role="status">
          {status}
        </div>
      )}
    </section>
  );
}
