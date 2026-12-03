# Bottle Pattern Studio

Draw a pattern on a tablet or phone, see it wrap around a bottle in Rhino, then have an **ABB IRB 120** robot arm draw it on the real bottle with markers.

<<<<<<< HEAD
<p align="center">
  <img src="docs/images/bottles.jpg" alt="Six glass bottles drawn by the robot with blue, red and white marker patterns" height="380">
  &nbsp;
  <img src="docs/images/robot-setup.jpg" alt="ABB IRB 120 drawing on a bottle, with finished bottles hanging above" height="380">
</p>
<p align="center">
  <sub><b>Left:</b> finished bottles, one marker colour per pass. &nbsp;·&nbsp; <b>Right:</b> the ABB IRB 120 drawing on a bottle in its holder.</sub>
</p>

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
=======
You don't need to write code or use a terminal. If you can open a file in Rhino and Grasshopper, you can use this.
>>>>>>> f28a547dd14c470bed8d576bfc4b8e63df397e5f

```
 Tablet / phone            Rhino computer                  Robot
 ───────────────           ───────────────────             ─────────────
 draw a pattern   ──Wi-Fi──▶ Grasshopper wraps it   ──────▶ draws it with
 press "Apply"               around the bottle              one marker
                                                             at a time
```

- **The tablet** runs a drawing app in its web browser. Nothing to install.
- **Rhino 8 + Grasshopper** receives the drawing and maps it onto the front half (180°) of the bottle.
- **The robot** draws one marker colour at a time. You swap the marker by hand between colours.

---

## 1. What you need

| | |
|---|---|
| 💻 **A computer with Rhino 8** | Windows or Mac. This is the "Rhino computer" in the steps below. |
| 🧩 **Grasshopper plugins** | The robot plugin **RC ABB** and any other plugins the definition uses. If one is missing, Grasshopper shows it as a red "missing component" when you open the file. |
| 🍾 **The Rhino model (`.3dm`)** | The bottle and robot cell that the Grasshopper file expects. |
| 📱 **A tablet or phone** | Any device with a camera and a web browser (iPad, Android, iPhone…). |
| 📶 **One shared Wi-Fi network** | The tablet and the Rhino computer must be on the **same Wi-Fi**. School and office Wi-Fi often blocks devices from talking to each other. If that happens, use a phone hotspot or a small router of your own. |

You do **not** need Node.js, Python, a terminal, or any coding tools.

## 2. Download

1. Go to the **[Releases page](https://github.com/YewonCALLI/ITAR2026/releases/latest)**.
2. Under **Assets**, click **`bottle-pattern-studio.zip`** to download it.
   ([Direct download link](https://github.com/YewonCALLI/ITAR2026/releases/latest/download/bottle-pattern-studio.zip))
3. Unzip it. On a Mac, double-click it. On Windows, right-click → **Extract All…**
4. Move the unzipped `bottle-pattern-studio` folder somewhere permanent, such as `Documents`. **Keep every file in that folder together.** The Grasshopper file needs the files next to it.

> ⚠️ **Don't use the green "Code → Download ZIP" button** on the main GitHub page. That gives you the source code, which isn't ready to use. Always download from **Releases**.

Inside the folder you'll find:

| File | What it is |
|---|---|
| `ITAR_IRB120_marker_holder_v4.gh` | **The Grasshopper file. This is the one you open.** |
| `out/` | The drawing app that the tablet opens |
| `bridge.py`, `grasshopper_receiver.py` | Code the Grasshopper file runs for you. You never open these. |
| `README.md` | This guide |

## 3. First-time setup

Do this once on the Rhino computer.

1. **Open Rhino 8** and open the bottle/robot model (`.3dm`).
2. **Open Grasshopper** (type `Grasshopper` in the Rhino command line), then open **`ITAR_IRB120_marker_holder_v4.gh`** from the unzipped folder.
3. Find the Python component with an `out` output. Once it reads **Bridge running**, the computer is ready to receive drawings.
4. **If a firewall pop-up appears**, click **Allow**. On Windows, tick **Private networks**. This lets the tablet reach the computer.
5. On the Rhino computer, open a web browser (Chrome, Safari, Edge…) and go to:

   **http://127.0.0.1:8765/**

   The drawing app opens with the **pairing code** already filled in.
6. Click **Tablet QR**. A QR code appears.
7. **Scan the QR code with the tablet's camera** and tap the link. The drawing app opens on the tablet and is already paired. The tablet remembers this, so you only scan once.

> 💡 `127.0.0.1` means "this computer", so that address only works on the Rhino computer. The tablet uses the address in the QR code, which looks like `http://192.168.x.x:8765/`.

## 4. Draw and send to the bottle

1. On the tablet, choose a **pattern mode** in the left bar. Modes are grouped by author (Yewon, Diego).
2. Choose a **marker colour** and draw. You don't have to use all eight colours. Only colours you actually draw with are sent.
3. Press **Apply to bottle**.
4. Look at Rhino: the pattern now wraps around the front of the bottle. You don't need to press anything in Grasshopper.

Press **Guide** in the app at any time to replay the short tutorial.

## 5. Draw it with the robot, one marker at a time

The robot holds one marker, so you draw one colour at a time.

1. In Grasshopper, find the **Value List** connected to the `marker` input and pick a colour, e.g. **Gold**.
2. The `selected` output now contains only the Gold lines. These are what the robot draws.
3. Put the Gold marker in the robot and run the robot program.
4. When it's done, put in the next marker, pick that colour in the Value List, and run again.
5. Repeat until every colour is done. The `markers` output lists which colours this pattern uses.

**Tips**

- Only change the Value List **after** the robot finishes a colour. The lines update immediately.
- **Don't press Apply on the tablet while the robot is drawing.** A new pattern replaces the old one immediately. To keep the current pattern, press **bake** first (see below).
- **bake** (a Grasshopper button) saves every colour into Rhino layers named `Bottle Pattern::Gold`, `Bottle Pattern::Red`, and so on. Pressing it again replaces those layers with the current pattern.

Marker colours and their numbers:

| 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| White | Gold | Silver | Bronze | Red | Blue | Green | Black |

## 6. Example modes

### Weave

Open **Yewon › Weave** in the left bar to design a woven cloth.

- **Draft** (right column): a small grid that repeats into cloth. Each square is one crossing. Black = the vertical thread (warp) is on top, white = the horizontal thread (weft) is on top. Tap a square, or the cloth itself, to flip it.
- **Colours**: the chips along the top (warp) and left (weft) of the draft give each thread colour A, B or C. Tap a chip to change it. Choose a marker for each of A / B / C. Changing only the colour order turns the same weave into stripes, houndstooth, pinwheels and more.
- **Columns / Rows** set the draft size, **Repeat ↔ / ↕** how many times it repeats, **Thread** the thread width, and **Fill** how many lines fill each thread (0 = outlines only).
- Very dense cloth can be too much to send. If you see a "too many points" message, lower Repeat or Fill.

### Legibility: find the smallest readable text

Open **Yewon › Legibility** to test how small text can be and still be read on the bottle.

- It draws the same word ("bottle") in **Spanish, Chinese and Korean** at several font sizes, one row per size.
- Type the sizes in **Sizes (mm)**, e.g. `30, 40, 50` (1–80 mm).
- **In our test on the bottle, text was readable from 43 mm.** The Results panel marks smaller sizes as "below" and draws a red line where 43 mm starts.
- After the robot draws the sheet, tick the sizes you can read. The panel shows the smallest readable size for each language, and **Copy results** copies the table.
- Measure **Field width** on the real bottle (half its circumference where the text sits) so the sizes come out true.

## 7. Troubleshooting

| Problem | What to do |
|---|---|
| The QR link won't open on the tablet | Check that both devices are on the **same Wi-Fi**. If they are, the network is probably blocking device-to-device traffic. Switch both to a phone hotspot. Also check that you clicked **Allow** on the firewall pop-up. |
| It worked yesterday, but the tablet can't connect today | The computer's network address changes when you switch Wi-Fi. In Grasshopper press **F5** (recompute) or restart Rhino, then show the **Tablet QR** again and rescan. |
| `out` doesn't say **Bridge running** | Make sure the `.gh` file is still inside the unzipped folder next to `bridge.py` and `out/`. Then restart Rhino. |
| Red "missing components" in Grasshopper | A plugin isn't installed (usually **RC ABB**). Install it, then restart Rhino. |
| `Invalid pattern (Unsupported pattern schema)` | The Grasshopper file and the drawing app are from different versions. Download the latest ZIP from Releases again and **restart Rhino**. |
| I want a new pairing code | Delete the hidden `.pairing-code` file in the folder and restart Rhino. |
| The drawing app opened from a website link can't send | The app has to be opened from the Rhino computer's address (the QR code), not from a website. |

Good to know: the drawing connection closes when you quit Rhino, and only the most recent pattern is kept, so **bake** anything you want to keep. Photos used in photo modes are processed on the tablet itself and never uploaded anywhere.

## License

This project is released under the **[MIT License](LICENSE)**. You're free to use, change and share it, including in commercial work, as long as you keep the copyright notice.

The project includes some third-party parts, which keep their own licenses:

- **U²-Net** background-removal model (`public/models/u2netp.onnx`): Apache License 2.0, by Xuebin Qin et al.
- **Pretendard** font: SIL Open Font License 1.1
- **af Another Sans** font: see its author's license terms
- **Hershey** single-stroke fonts: public domain (converted with the MIT-licensed `hersheytext` package)

---

# Technical reference

Everything below is for people who want to change the Grasshopper definition or the drawing app. You don't need it to use the studio.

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

Don't add another model or copy `lib/background.ts`. Use the shared hook, which loads the U²-Net model once per page and shares it between every mode:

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

### Publishing a release (maintainers)

Users download from GitHub Releases, so every change to the editor or the `.gh` needs a new release:

1. Run `npm run package`. This creates `dist/bottle-pattern-studio.zip`.
2. On GitHub, open **Releases → Draft a new release**, create a tag (e.g. `v1.1.0`), and attach `dist/bottle-pattern-studio.zip`. **Keep the file name exactly as is**, because the README's direct download link points to it.
3. Publish. The download link in this README then serves the new ZIP automatically.

The bottle/robot `.3dm` model isn't in the ZIP. Attach it to the release as well, or say where to get it.
