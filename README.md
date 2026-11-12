# Pattern Room

Next.js 15 App Router + React 19 + TypeScript + Tailwind CSS 4.

## Local development

```sh
npm install
npm run dev
```

Open http://localhost:3000. Build a static export with `npm run build` (output: `out/`).

## Workflow

1. Upload a PNG/JPG/WebP (or use the built-in still life).
2. Choose a grid; click or Shift-click regions.
3. Choose a preset and Apply pattern. Tone controls translate the source image into strokes.
4. Open Python studio, edit `generate(size=100, spacing=10, seed=1)` and Run pattern.
5. Return a list of polylines: `[[[x,y], [x,y], ...], ...]` in a 100×100 coordinate space.
6. Save the preset, apply it, then Export image. PNG exports omit selection/grid UI.
7. Feed the PNG path into Grasshopper's existing image input (USE CANVAS=False in the earlier GH definition).

## Python

CPython runs locally through Pyodide 0.27.7 in a Web Worker. Runtime assets are vendored in `public/python/`. No external Python service or Rhino installation required. Python standard library only; Rhino.Geometry is unavailable. A 30-second timeout restarts the worker; outputs are limited to 2,000 strokes and 100,000 points.

Built-in tile previews use equivalent TypeScript generators for immediate interaction. User-authored presets always use Python output. A saved preset captures the generated strokes; change spacing/seed and rerun to regenerate.

## Persistence and files

Saved custom presets persist in this browser's localStorage. Save/Open project exports/imports JSON including presets, region assignments, parameters and the source image. Images are processed locally. No accounts, cloud database or WebSocket bridge are implemented. Use project files for sharing/backups. Source opacity defaults to zero for pure dark strokes on white.

## Layers (object segmentation)

Switch Layout to **Layers** to split the source image into objects instead of a grid.

- **Pick**: click an object to cut it out as a layer. Shift/Alt-click excludes an area. Clicking while Background is selected starts a new object.
- **Brush + / Brush −**: paint the selected layer's mask to fix edges.
- **Apply** sets the selected layer's pattern; **Tiles** sets how many pattern tiles span the canvas width.
- Pixels not in any object belong to **Background** (no pattern by default).

Segmentation uses SlimSAM (`Xenova/slimsam-77-uniform`, a compressed Segment Anything model) through transformers.js in a Web Worker (`workers/sam.worker.ts`). The model is downloaded from Hugging Face on first use and cached by the browser, so the first run needs a connection. Images never leave the browser. Layer masks are saved in project files (bit-packed).

## Main files

- `app/page.tsx`, `app/layout.tsx`: route entry and document shell
- `app/globals.css`: design tokens (color, type, shape) and component styles
- `components/Studio.tsx`: app state and actions; composes the panels below
- `components/Header.tsx`, `PatternLibrary.tsx`, `CompositionCanvas.tsx`, `ControlPanel.tsx`, `PythonStudio.tsx`, `Tile.tsx`: UI
- `hooks/usePythonRunner.ts`: Pyodide worker lifecycle and 30s timeout
- `hooks/usePresetLibrary.ts`: saved presets in localStorage
- `hooks/useSegmenter.ts`, `workers/sam.worker.ts`: SlimSAM segmentation
- `lib/layers.ts`: layer masks, brush, overlay, mask packing
- `components/LayerPanel.tsx`: layer list and tools
- `lib/composition.ts`: source image and patterned-canvas rendering
- `lib/project.ts`: project JSON validation, file helpers
- `lib/patterns.ts`: built-in pattern definitions and Python starter code
- `public/python-worker.js`: Python runtime and output validation
- `public/fonts/`: Pretendard, af Another Sans (from SDM2025/2026)
