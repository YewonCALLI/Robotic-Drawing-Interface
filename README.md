# Bottle Pattern Studio

Draw a repeating tile on a tablet or phone, press **Apply to bottle**, and Rhino 8 / Grasshopper maps it onto the front 180° of the bottle. Strokes are split by marker colour so the robot can draw one marker at a time. The server runs inside Rhino (started by the Grasshopper component), so the Rhino computer never needs a terminal.

## What you need

- **Rhino 8** (the component is a Python 3 Script component).
- The Grasshopper plugins used by the definition, such as **RC ABB**. Missing plugins show up as "missing components" when the .gh opens.
- The Rhino model the definition references (the bottle and robot cell `.3dm`). Open it before the .gh.
- The tablet and the Rhino computer on the **same network**. Some school or office Wi-Fi blocks device-to-device traffic; if the QR link won't open, use a phone hotspot or a separate router.

## Quick start (Rhino computer)

1. Unzip `bottle-pattern-studio.zip`. It contains the built editor (`out/`), `bridge.py`, `grasshopper_receiver.py` and the Grasshopper definition, so **no Node.js or install** is needed.
2. In Rhino 8, open the `.3dm`, then open `ITAR_IRB120_marker_holder_v4.ghx.gh` from the unzipped folder. The component starts the server and `out` shows **Bridge running**.
3. If your firewall asks whether Rhino may accept incoming connections, choose **Allow** (macOS) or allow on **private networks** (Windows).
4. On the same computer, open **http://127.0.0.1:8765/** in a browser. The pairing code fills in automatically. Press **Tablet QR**.
5. Scan the QR code with the tablet's camera. The editor opens with the code filled in, and the tablet remembers it.
6. Draw, press **Apply to bottle**, and the pattern appears on the bottle in Rhino. No Fetch button needed.

`127.0.0.1` means "this computer", so that address only works on the Rhino computer itself. Tablets use the address inside the QR code (`http://192.168.x.x:8765/`).

## Drawing with markers

1. In the editor, pick a marker colour above the tile and draw. You don't need all eight: only markers that have strokes are sent.
2. In Grasshopper, choose a marker in the **Value List** connected to `marker`. `selected` then contains only that marker's strokes. Feed it to the robot path.
3. When the robot finishes, swap the physical marker, choose the next one in the Value List and run again. The `markers` output lists the markers this pattern uses.
4. Optionally press **bake** to save every marker into Rhino layers (`Bottle Pattern::Gold`, …). Pressing it again replaces those layers' contents with the current pattern.

Value List contents (name = value):

```
White = 0
Gold = 1
Silver = 2
Bronze = 3
Red = 4
Blue = 5
Green = 6
Black = 7
```

Tips:

- Change the Value List only after a marker is finished; `selected` updates immediately.
- A new pattern from a tablet recomputes the component. Don't send while the robot is drawing, or bake first.

## Photo modes: ASCII and Glyph

In the left bar, open **Yewon › ASCII** or **Yewon › Glyph** (the ☰ button in the header shows or hides the bar), then **Add photo** (on a tablet this can open the camera). The whole photo is used at its own proportions (nothing is cropped) and split into square cells; darker cells get denser characters.

- On the bottle the pattern keeps the photo's real proportions: Grasshopper measures the bottle and uses the largest area that fits within the front 180° and 60% of the body height. Wide photos use the full 180°; tall photos get narrower but taller. `out` shows the area used.
- **Columns** is the number of cells across; tall photos get more rows. Removed backgrounds always stay empty, even with **Invert**.

- **ASCII · Outline** (default) traces the photo like a contour drawing:
  1. The boundary between light and dark (mid-grey) is drawn as a line. **Brightness** moves where that boundary falls.
  2. A `0` sits on the outline every 2 cells.
  3. Away from the outline, digits are scattered by ordered dithering: `7` in dark areas, `1` in mid-tones, nothing in light areas. Darker areas get more digits, never a solid block.
- **ASCII · Ramp** fills every cell with one of all 94 printable ASCII characters (letters, digits, symbols), drawn in the Hershey single-stroke font. Each cell gets the character whose ink is closest to its darkness.
- **Glyph** uses square CJK-style characters (一 二 三 川 口 日 月 田 目 冊 囲 回) whose density grows with their number of strokes.
- Every character is drawn with **single lines** (no filled shapes), so the robot can trace it with a pen.
- The photo's tones are stretched automatically (auto levels), so even flat photos use the full range of characters.
- **Columns** sets the grid size; **Contrast**, **Brightness**, **Detail** (edge sharpening, so features like eyes survive the coarse grid) and **Invert** shape the result. The bar under the preview shows the number of characters, strokes and points.
- **Remove background** finds the subject and drops the background, so only the subject turns into characters. It runs a small model (U²-Net, 4.6 MB) in the browser: the first use takes a few seconds to load, nothing is uploaded, and it works without internet because the model and runtime are served by the Rhino computer. Photos with a transparent background (PNG) also stay empty where transparent.
- The whole result is sent as one layer in the selected marker colour. More than 30,000 points can't be sent. Lower **Columns** if needed.
- The photo is processed in the browser and never uploaded.
- More columns means many more strokes for the robot to draw and more mapping work in Grasshopper. Start around 30–40 columns.

The glyph shapes live in `lib/glyphs.ts`; each set is sorted by ink automatically, so you can add or redraw characters there.

## Grasshopper component

The definition in the ZIP already contains the component. To add it to another definition: place a **Python 3 Script** component, paste `grasshopper_receiver.py`, create the inputs and outputs below (inputs set to **Item access**), and save the .gh in the folder that contains `bridge.py` and `out/` (or set `project`).

| Input | Type hint | Connect |
|---|---|---|
| `bottle` | Brep | The **`bottle` output of `Bottle Lines`**, the same body the robot planes component uses |
| `front` | float | Angle slider. 0° if the bottle's front faces world +X, 90° for +Y |
| `marker` | str | **Value List** above: the marker the robot draws now. Empty = all markers |
| `bake` | bool | **Button**: bake every marker into Rhino layers |
| `project` | str (optional) | Folder with `bridge.py`; defaults to the .gh file's folder |
| `port` | int (optional) | Defaults to 8765 |

| Output | Meaning |
|---|---|
| `out` | Server status, pattern version, markers used, missed samples |
| `selected` | Mapped strokes of the chosen `marker` only. **Connect this to the robot path** |
| `markers` | Markers in this pattern and their stroke counts, e.g. `{3} Bronze · 26 strokes` |
| `body` | The bottle Brep the pattern was mapped onto. Connect it to the robot planes component's `bottle` input so curves and planes use the same body (naming this output `bottle` also works) |
| `mapped` | Mapped strokes of every marker as a tree: branch `{0}` White … `{7}` Black |
| `combined` | Every marker's strokes in one list (the old `mapped` format). `selected` equals this when `marker` is empty |
| `flat` | The pattern laid flat in a 100×100 square near the origin, one branch per marker. For checking only; **never connect it to the robot** |
| `code` | Pairing code |
| `editor` | Editor address on this computer (`http://127.0.0.1:8765/`) |
| `tablet` | Address tablets use |

You can delete unused outputs (`flat`, `mapped`, `combined`, `code`, `editor`, `tablet`) and the old `refresh` input; the script ignores them.

Marker numbers: 0 White · 1 Gold · 2 Silver · 3 Bronze · 4 Red · 5 Blue · 6 Green · 7 Black. To change the list, update `MARKERS` in both `lib/pattern.ts` and `bridge.py`, and `MARKER_COLORS` in `grasshopper_receiver.py`.

## Good to know

- The pairing code is saved in `.pairing-code` (not in git or the ZIP), so it stays the same across Rhino restarts. Delete the file and restart Rhino for a new code.
- The code and the QR are only shown on the Rhino computer itself (127.0.0.1).
- The server stops when Rhino quits and keeps only the latest pattern in memory.
- After editing `bridge.py` or the component code, **restart Rhino** so the new code loads. An error like `Invalid pattern (Unsupported pattern schema)` means the running bridge is older than the editor.
- If the network changes (e.g. a different Wi-Fi), the Rhino computer's IP changes: recompute (F5) or restart Rhino and show the Tablet QR again.
- A deployed copy of the editor (e.g. on Vercel) can't send patterns. The editor must be opened from the Rhino computer's address.

### Testing without Rhino

`python3 bridge.py --bind 0.0.0.0` runs the server on its own (`--new-code` replaces the code, `--host 192.168.x.x` sets the tablet IP). Don't run it while Rhino's component uses the same port.

## Mapping

For drawn patterns, the horizontal axis maps to ±90° around the bottle's front and the band covers 34% of the body's height, centred at 44% (`CENTER` in `lib/pattern.ts`). Photo patterns send their aspect ratio; the band is then sized from the bottle's radius at the front so the photo keeps its proportions, within 180° and 60% of the body height (`MAX_BAND` in `grasshopper_receiver.py`). The tile repeats 3 times across and 2 times down (`COLUMNS`, `ROWS`). The body stands along world Z, and the axis passes through the centre of its XY bounding box. Each 2D sample casts a radial ray from the axis and takes the outermost hit on the Brep, so strokes sit on the outer surface.

## Developing the editor

Next.js 15 (App Router), React 19, TypeScript and Tailwind CSS 4. You need **Node.js 20 or newer** (`node -v`).

### Install and run

Clone the repo, then use **either** Yarn or npm:

```sh
git clone https://github.com/YewonCALLI/ITAR2026.git
cd ITAR2026

# Yarn
yarn               # install (once, and again after pulling if package.json changed)
yarn dev           # editor at http://127.0.0.1:3000/

# or npm
npm install
npm run dev
```

| Yarn | npm | What it does |
|---|---|---|
| `yarn dev` | `npm run dev` | Editor at http://127.0.0.1:3000/, reloads on save |
| `yarn build` | `npm run build` | Static site in `out/`, served by `bridge.py` |
| `yarn typecheck` | `npm run typecheck` | Type-check everything; run before opening a PR |
| `yarn package` | `npm run package` | Build + `dist/bottle-pattern-studio.zip` for the Rhino computer |

- `dev` and `build` first copy the background-removal runtime into `public/ort/` (`scripts/copy-ort.mjs`), so they work the same with Yarn 1, Yarn 2+ and npm. `.yarnrc.yml` makes Yarn 2+ install into `node_modules` for this.
- `package-lock.json` is the only lockfile in git. Yarn creates a local `yarn.lock`, which is ignored.
- The dev server forwards `/api/*` to the bridge at `http://127.0.0.1:8765` (override with `BRIDGE_URL`) and only listens on this computer. To test sending, run `python3 bridge.py` alongside. To test with a tablet, build and use the bridge address. Run `package` again after changing the editor or the .gh, then send the new ZIP.

### Adding your own pattern mode

Each person has a folder in `components/modes/`. Every mode in it shows up in the left bar under that person's name.

```
components/modes/
  index.ts         folders shown in the left bar (Yewon, Diego); you rarely touch this
  types.ts         the contract every mode follows (shared; change only by agreement)
  yewon/
    index.ts       YEWON_MODES: Yewon's list
    seamless_pattern.tsx, photo.tsx
  diego/
    index.ts       DIEGO_MODES: Diego's list
    template.tsx   example mode to copy (concentric rings)
```

1. Copy `diego/template.tsx` to `<your folder>/<your-mode>.tsx`.
2. Give it a unique tab id and a label, e.g. `tabs: [{ id: 'diego-wave', label: 'Wave' }]`.
3. Import it in **your folder's** `index.ts` and add it to your list.

A mode is a React hook that returns three things (see `types.ts`):

- `main`: everything under the left bar (toolbar, `MarkerPicker`, the stage, one line of help)
- `side`: the first box in the right column (a preview, tips…)
- `payload()`: what **Apply to bottle** sends: `{ layers, aspect? }` with 0–1 coordinates over the bottle field, or a message string if something is missing

The studio handles the marker colour, pairing, sending and status messages for you. Every mode keeps its state while another mode is open.

### Working together without breaking each other's modes

- **Stay in your own folder.** Put your mode's code in `components/modes/<you>/` and longer maths in `lib/<you>/`. Don't edit the other person's folder; ask them or open an issue instead.
- **Shared files** (`components/Studio.tsx`, `components/modes/types.ts`, `components/modes/index.ts`, `lib/pattern.ts`, `lib/background.ts`, `hooks/`, `bridge.py`, `grasshopper_receiver.py`, the `.gh`) change only in their own small PR that both of you agree on.
- **Tab ids must be unique.** Prefix them with your name (`diego-wave`). A duplicate stops the app with a message naming both owners.
- **Errors stay in their mode.** If one mode crashes while rendering, only that mode shows the error; the left bar, other modes and Apply keep working. Errors thrown in a mode's hook logic (outside JSX) can still stop the whole page, so test your mode before merging.
- **Saved settings:** prefix any `localStorage` key with your name (`diego.wave.size`).
- **Git:** one branch per mode (`diego/wave`), pull `main` before you start, open a PR, and run `typecheck` + `build` before merging. The `.gh` file is binary and can't be merged: only one person edits it at a time.

### Reusing background removal

Don't add another model or copy `lib/background.ts`. Use the shared hook, which loads the same U²-Net model the ASCII/Glyph modes use (it's loaded once per page and shared by every mode):

```tsx
import { useBackgroundRemoval } from '@/hooks/useBackgroundRemoval';

const [removeBg, setRemoveBg] = useState(false);
const bg = useBackgroundRemoval(image, removeBg); // image: HTMLImageElement | null
const source = removeBg ? bg.canvas : image;      // null while removing; show bg.removing / bg.error
```

`bg.url` is the cut-out as a data URL for an `<img>` thumbnail. The model (`public/models/u2netp.onnx`) and runtime (`public/ort/`) are served by this site, so it works offline and photos never leave the device.

### Where things are

- `app/globals.css`: design tokens (colour, type, text sizes, breakpoints)
- `components/Studio.tsx`: app layout, pairing and sending; runs the modes
- `components/ModeSidebar.tsx`: left bar with a folder per person
- `components/ModeBoundary.tsx`: keeps a mode's rendering error inside that mode
- `components/modes/`: pattern modes (see above)
- `components/DrawCanvas.tsx`, `RepeatPreview.tsx`: Seamless Pattern canvas and repeat preview
- `components/MarkerPicker.tsx`: marker colours and per-marker clearing
- `components/PhotoControls.tsx`, `PhotoCanvas.tsx`, `hooks/usePhoto.ts`: photo modes (photo settings, preview)
- `hooks/useBackgroundRemoval.ts`, `lib/background.ts`, `public/models/`: background removal (U²-Net u2netp, Apache-2.0, on onnxruntime-web)
- `lib/glyphs.ts`, `lib/photo.ts`: single-line ASCII and glyph sets; photo-to-grid conversion
- `lib/outline.ts`: ASCII Outline style (marching-squares outline, 0 / 1 / 7 placement)
- `lib/hershey.ts`: Hershey Sans 1-stroke glyphs for printable ASCII (generated from the MIT-licensed `hersheytext` package; the Hershey fonts are public domain)
- `components/Tutorial.tsx`: first-visit tutorial (reopen with **Guide**; seen state in localStorage `itar2026.tutorialSeen`)
- `components/PairingDialog.tsx`, `hooks/usePairing.ts`: pairing code auto-fill and the tablet QR
- `components/Header.tsx`, `Button.tsx`, `SectionHead.tsx`, `Modal.tsx`: UI
- `hooks/useCanvas.ts`: HiDPI canvas sizing
- `lib/pattern.ts`: markers, tile repeats, seam steps, conversion to the Rhino payload, fixed values (`COLUMNS`, `ROWS`, `CENTER`)
- `bridge.py`: server for the editor and the latest pattern; runs inside Rhino or standalone
- `grasshopper_receiver.py`: Grasshopper component code
- `public/fonts/`: Pretendard, af Another Sans
