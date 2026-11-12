'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { builtin, presets as defaults, type Lines, type Preset } from '@/lib/patterns';
import { compositionToSVG, createSourceCanvas, defaultCells, DEFAULT_TONE, renderComposition, type Cell, type GridSize, type Layout, type ToneSettings } from '@/lib/composition';
import { download, downloadJSON, loadImage, parseProject, readFileAsDataURL, type Mode, type ParsedProject, type ProjectFile } from '@/lib/project';
import { BACKGROUND_ID, buildOwnerMap, createBackground, createLayer, drawOverlay, packMask, paintStroke, type Layer } from '@/lib/layers';
import { usePresetLibrary } from '@/hooks/usePresetLibrary';
import { usePythonRunner } from '@/hooks/usePythonRunner';
import { useSegmenter } from '@/hooks/useSegmenter';
import { Header } from './Header';
import { PatternLibrary } from './PatternLibrary';
import { CompositionCanvas } from './CompositionCanvas';
import { ControlPanel, type ExportFormat } from './ControlPanel';
import { LayerPanel, type LayerTool } from './LayerPanel';
import { PythonStudio } from './PythonStudio';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const DEMO_IMAGE_NAME = 'Still life / demo';

export function Studio() {
  const [message, setMessage] = useState('');

  // composition
  const [library, setLibrary] = usePresetLibrary(() => setMessage('Browser storage is full. Download the project to keep your work.'));
  const [activeId, setActiveId] = useState('waves');
  const [mode, setMode] = useState<Mode>('grid');
  const [cells, setCells] = useState<Cell[]>(defaultCells);
  const [history, setHistory] = useState<Cell[][]>([]);
  const [selected, setSelected] = useState<number[]>([1]);
  const [grid, setGrid] = useState<GridSize>({ cols: 4, rows: 3 });
  const [tone, setTone] = useState<ToneSettings>(DEFAULT_TONE);
  const [showGrid, setShowGrid] = useState(true);
  const [sourceView, setSourceView] = useState(false);
  const [exportSize, setExportSize] = useState(2048);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');

  // layers
  const [layers, setLayers] = useState<Layer[]>(() => [createBackground()]);
  const [selectedLayer, setSelectedLayer] = useState(BACKGROUND_ID);
  const [tool, setTool] = useState<LayerTool>('select');
  const [brush, setBrush] = useState(16);
  const [tiles, setTiles] = useState(4);
  /** Bumped while brushing (overlay only); committed to the render on pointer up. */
  const [liveVersion, setLiveVersion] = useState(0);
  const [renderVersion, setRenderVersion] = useState(0);
  const segmenter = useSegmenter();

  // source image
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [imageURL, setImageURL] = useState('');
  const [imageName, setImageName] = useState(DEMO_IMAGE_NAME);
  const [aspect, setAspect] = useState(1);

  // python studio
  const [editorOpen, setEditorOpen] = useState(false);
  const [code, setCode] = useState(defaults[1].code);
  const [name, setName] = useState('Waves study');
  const [seed, setSeed] = useState(1);
  const [result, setResult] = useState<Lines | null>(null);
  const [error, setError] = useState('');

  const python = usePythonRunner({ onStatus: () => {}, onResult: setResult, onError: setError });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const stroke = useRef<{ layerId: string; last: [number, number] } | null>(null);

  const chosen = library.find((p) => p.id === activeId) || library[0];
  const source = useMemo(() => (typeof document === 'undefined' ? null : createSourceCanvas(image, aspect)), [image, aspect]);
  const sourceSize = source ? source.width * source.height : 0;
  const layerIndex = Math.max(0, layers.findIndex((l) => l.id === selectedLayer));

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const liveOwner = useMemo(() => buildOwnerMap(layers, sourceSize), [layers, sourceSize, liveVersion]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const renderOwner = useMemo(() => buildOwnerMap(layers, sourceSize), [layers, sourceSize, renderVersion]);

  const layout = useMemo<Layout>(
    () =>
      mode === 'grid'
        ? { kind: 'grid', cells, grid }
        : { kind: 'layers', layers: layers.map((l) => ({ preset: l.preset, rotation: l.rotation })), owner: renderOwner, tiles },
    [mode, cells, grid, layers, renderOwner, tiles],
  );

  const render = useCallback(
    (target: HTMLCanvasElement, size?: number, exporting = false) => {
      if (!source) return;
      renderComposition(target, { source, aspect, layout, library, tone, size, sourceView: sourceView && !exporting });
    },
    [source, aspect, layout, library, tone, sourceView],
  );

  useEffect(() => {
    if (canvasRef.current) render(canvasRef.current);
  }, [render]);

  // layer overlay
  useEffect(() => {
    if (mode === 'layers' && overlayRef.current && source) drawOverlay(overlayRef.current, liveOwner, source.width, source.height, layerIndex);
  }, [mode, liveOwner, source, layerIndex]);

  // analyse the image with SlimSAM whenever layers mode meets a new source
  const { encode } = segmenter;
  useEffect(() => {
    if (mode === 'layers' && source) encode(source);
  }, [mode, source, encode]);

  /* ── grid actions ── */
  function editCells(next: Cell[]) {
    setHistory((h) => [...h.slice(-19), cells]);
    setCells(next);
  }

  function undo() {
    setCells(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
  }

  function changeGrid(cols: number, rows: number) {
    setGrid({ cols, rows });
    setSelected([0]);
    setHistory([]);
    setCells(Array.from({ length: cols * rows }, (_, i) => cells[i] || { preset: activeId, rotation: 0 }));
  }

  function selectRegion(i: number, additive: boolean) {
    if (!additive) setSelected([i]);
    else setSelected(selected.includes(i) ? selected.filter((v) => v !== i) : [...selected, i]);
  }

  /* ── layer actions ── */
  const updateLayer = (id: string, patch: Partial<Layer>) => setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const touchMasks = () => {
    setLiveVersion((v) => v + 1);
    setRenderVersion((v) => v + 1);
  };

  function newLayer(): Layer {
    const layer = createLayer(layers.length, sourceSize, activeId);
    setLayers((ls) => [...ls, layer]);
    setSelectedLayer(layer.id);
    return layer;
  }

  function resetLayer() {
    if (selectedLayer === BACKGROUND_ID) return;
    updateLayer(selectedLayer, { points: [], mask: new Uint8Array(sourceSize) });
    touchMasks();
  }

  function deleteLayer() {
    if (selectedLayer === BACKGROUND_ID) return;
    setLayers((ls) => ls.filter((l) => l.id !== selectedLayer));
    setSelectedLayer(BACKGROUND_ID);
    touchMasks();
  }

  /** The layer brushing or picking acts on — a new object when the background is selected. */
  function targetLayer(): Layer {
    const current = layers.find((l) => l.id === selectedLayer);
    if (current && current.id !== BACKGROUND_ID && current.mask?.length === sourceSize) return current;
    return newLayer();
  }

  async function pick(x: number, y: number, label: 0 | 1) {
    if (segmenter.state !== 'ready') return;
    const layer = targetLayer();
    const points = [...layer.points, { x, y, label }];
    updateLayer(layer.id, { points });
    try {
      const mask = await segmenter.decode(points);
      if (mask.length !== sourceSize) return;
      updateLayer(layer.id, { mask });
      touchMasks();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Segmentation failed.');
    }
  }

  const relative = (e: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };

  function brushTo(layer: Layer, to: [number, number], from: [number, number]) {
    if (!source || !layer.mask) return;
    // brush size is in screen px; convert to source px
    const scale = source.width / (overlayRef.current?.getBoundingClientRect().width || source.width);
    paintStroke(layer.mask, source.width, source.height, from, to, brush * scale, tool === 'add' ? 1 : 0);
    setLiveVersion((v) => v + 1);
  }

  const layerPointer = {
    down(e: PointerEvent<HTMLCanvasElement>) {
      if (!source) return;
      const [x, y] = relative(e);
      if (tool === 'select') {
        pick(x, y, e.shiftKey || e.altKey ? 0 : 1);
        return;
      }
      const layer = targetLayer();
      e.currentTarget.setPointerCapture(e.pointerId);
      const at: [number, number] = [x * source.width, y * source.height];
      stroke.current = { layerId: layer.id, last: at };
      brushTo(layer, at, at);
    },
    move(e: PointerEvent<HTMLCanvasElement>) {
      if (!stroke.current || !source) return;
      const layer = layers.find((l) => l.id === stroke.current!.layerId);
      if (!layer) return;
      const [x, y] = relative(e);
      const at: [number, number] = [x * source.width, y * source.height];
      brushTo(layer, at, stroke.current.last);
      stroke.current.last = at;
    },
    up() {
      if (!stroke.current) return;
      stroke.current = null;
      setRenderVersion((v) => v + 1);
    },
  };

  /* ── apply / rotate (both modes) ── */
  function applyPattern() {
    if (mode === 'grid') editCells(cells.map((c, i) => (selected.includes(i) ? { ...c, preset: activeId } : c)));
    else updateLayer(selectedLayer, { preset: activeId });
  }

  function rotateSelection() {
    if (mode === 'grid') editCells(cells.map((c, i) => (selected.includes(i) ? { ...c, rotation: (c.rotation + 45) % 360 } : c)));
    else {
      const l = layers[layerIndex];
      updateLayer(l.id, { rotation: (l.rotation + 45) % 360 });
    }
  }

  /* ── presets ── */
  function choose(p: Preset) {
    setActiveId(p.id);
    setCode(p.code);
    setName(p.name + (p.kind === 'SAVED' ? '' : ' study'));
    setResult(p.lines || null);
    setError('');
  }

  function deleteActivePreset() {
    setLibrary((l) => l.filter((p) => p.id !== activeId));
    setCells((c) => c.map((v) => (v.preset === activeId ? { ...v, preset: 'lines' } : v)));
    setLayers((ls) => ls.map((l) => (l.preset === activeId ? { ...l, preset: '' } : l)));
    choose(defaults[0]);
  }

  function runPython() {
    setError('');
    python.run(code, tone.spacing, seed);
  }

  function savePreset() {
    if (!result) {
      setError('Run your code successfully before saving.');
      return;
    }
    const p: Preset = { id: crypto.randomUUID(), name: name.trim() || 'Untitled pattern', kind: 'SAVED', code, lines: result, color: '#ffffff' };
    setLibrary((l) => [...l, p]);
    setActiveId(p.id);
    setEditorOpen(false);
  }

  /* ── files ── */
  async function uploadImage(file?: File) {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) return setMessage('Choose a PNG, JPG or WebP image.');
    if (file.size > MAX_IMAGE_BYTES) return setMessage('Please use an image smaller than 20 MB.');
    try {
      const url = await readFileAsDataURL(file);
      const img = await loadImage(url);
      setImage(img);
      setImageURL(url);
      setImageName(file.name);
      setAspect(img.width / img.height);
      // masks belong to the previous image
      setLayers((ls) => [ls[0]]);
      setSelectedLayer(BACKGROUND_ID);
      setMessage('');
    } catch {
      setMessage('This image could not be opened.');
    }
  }

  function exportImage() {
    if (!source) return;
    if (exportFormat === 'svg') {
      // vector paths, uniform 1-unit strokes (source opacity and stroke weight don't apply)
      const svg = compositionToSVG({ source, aspect, layout, library, tone, size: exportSize });
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      download(url, `pattern-room-${exportSize}.svg`);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    const cv = document.createElement('canvas');
    render(cv, exportSize, true);
    download(cv.toDataURL('image/png'), `pattern-room-${exportSize}.png`);
  }

  function saveProject() {
    const project: ProjectFile = {
      version: 1, library, cells, cols: grid.cols, rows: grid.rows, ...tone, seed, imageURL, imageName, aspect,
      mode, tiles,
      maskWidth: source?.width, maskHeight: source?.height,
      layers: layers.map((l) => ({ id: l.id, name: l.name, preset: l.preset, rotation: l.rotation, points: l.points, mask: l.mask ? packMask(l.mask) : null })),
    };
    downloadJSON(project, 'pattern-room-project.json');
  }

  async function openProject(file?: File) {
    if (!file) return;
    let p: ParsedProject;
    try {
      p = parseProject(JSON.parse(await file.text()));
    } catch {
      return setMessage('Could not open this project. Choose a valid Pattern Room JSON file.');
    }
    setLibrary(p.library);
    setCells(p.cells);
    setGrid({ cols: p.cols, rows: p.rows });
    setSelected([0]);
    setHistory([]);
    setTone({ spacing: p.spacing, weight: p.weight, contrast: p.contrast, threshold: p.threshold, imageOpacity: p.imageOpacity });
    setSeed(p.seed);
    setMode(p.mode);
    setTiles(p.tiles);
    setLayers(p.layers && p.layers.length ? p.layers : [createBackground()]);
    setSelectedLayer(BACKGROUND_ID);
    touchMasks();
    setImageName(p.imageName);
    setImageURL(p.imageURL);
    if (p.imageURL) {
      const img = await loadImage(p.imageURL).catch(() => null);
      setImage(img);
      setAspect(img ? img.width / img.height : 1);
    } else {
      setImage(null);
      setAspect(1);
    }
    setMessage('');
  }

  const previewLines = useMemo(() => result || chosen.lines || builtin(chosen.id, tone.spacing), [result, chosen, tone.spacing]);

  const modelStatus =
    mode !== 'layers' ? ''
    : segmenter.state === 'loading' ? `Loading model ${segmenter.progress}%`
    : segmenter.state === 'encoding' ? 'Analysing image…'
    : segmenter.state === 'error' ? 'Model failed to load'
    : '';

  const current = layers[layerIndex];

  return (
    <main className="app">
      <Header onOpenStudio={() => setEditorOpen(true)} onOpenProject={() => projectInput.current?.click()} onSaveProject={saveProject} onExport={exportImage} />

      <div className="studio">
        <PatternLibrary
          library={library}
          activeId={activeId}
          onChoose={choose}
          onCreate={() => {
            setEditorOpen(true);
            setResult(null);
          }}
          onDeleteActive={deleteActivePreset}
          imageURL={imageURL}
          imageName={imageName}
          onPickImage={() => imageInput.current?.click()}
        />
        <CompositionCanvas
          mode={mode}
          overlayRef={overlayRef}
          onLayerPointer={layerPointer}
          modelStatus={modelStatus}
          cursor={tool === 'select' ? (segmenter.state === 'ready' ? 'crosshair' : 'progress') : 'cell'}
          canvasRef={canvasRef}
          aspect={aspect}
          cells={cells}
          grid={grid}
          selected={selected}
          onSelect={selectRegion}
          sourceView={sourceView}
          onSourceViewChange={setSourceView}
          showGrid={showGrid}
          onToggleGrid={() => setShowGrid((v) => !v)}
          canUndo={history.length > 0}
          onUndo={undo}
          onDropFile={uploadImage}
          status={message || (segmenter.state === 'error' ? segmenter.error : '')}
        />
        <ControlPanel
          mode={mode}
          onModeChange={setMode}
          layerSection={
            <LayerPanel
              layers={layers}
              library={library}
              selectedId={selectedLayer}
              onSelect={setSelectedLayer}
              onNew={newLayer}
              onReset={resetLayer}
              onDelete={deleteLayer}
              tool={tool}
              onToolChange={setTool}
              brush={brush}
              onBrushChange={setBrush}
              tiles={tiles}
              onTilesChange={setTiles}
            />
          }
          targetLabel={mode === 'grid' ? `${selected.length} selected` : current.name}
          canApply={mode === 'grid' ? selected.length > 0 : true}
          onClearPattern={mode === 'layers' ? () => updateLayer(current.id, { preset: '' }) : undefined}
          grid={grid}
          onGridChange={changeGrid}
          onSelectAll={() => setSelected(cells.map((_, i) => i))}
          chosen={chosen}
          onApply={applyPattern}
          onEditSource={() => {
            choose(chosen);
            setEditorOpen(true);
          }}
          tone={tone}
          onToneChange={(key, value) => setTone((t) => ({ ...t, [key]: value }))}
          onRotate={rotateSelection}
          exportSize={exportSize}
          onExportSizeChange={setExportSize}
          exportFormat={exportFormat}
          onExportFormatChange={setExportFormat}
        />
      </div>

      <input
        ref={imageInput}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        hidden
        onChange={(e) => {
          uploadImage(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={projectInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          openProject(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {editorOpen && (
        <PythonStudio
          code={code}
          onCodeChange={(c) => {
            setCode(c);
            setResult(null);
          }}
          name={name}
          onNameChange={setName}
          seed={seed}
          onSeedChange={(s) => {
            setSeed(s);
            setResult(null);
          }}
          previewLines={previewLines}
          result={result}
          error={error}
          busy={python.busy}
          onRun={runPython}
          onSave={savePreset}
          onClose={() => setEditorOpen(false)}
        />
      )}
    </main>
  );
}
