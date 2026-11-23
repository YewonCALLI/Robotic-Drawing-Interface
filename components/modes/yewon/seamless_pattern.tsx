"use client";
import { useReducer, useRef, useState } from "react";
import {
  finalLayers,
  MARKERS,
  sampleFlower,
  STEPS,
  type Point,
  type Step,
  type Stroke,
} from "@/lib/pattern";
import { Button } from "../../Button";
import { DrawCanvas } from "../../DrawCanvas";
import { MarkerPicker } from "../../MarkerPicker";
import { RepeatPreview } from "../../RepeatPreview";
import { SectionHead } from "../../SectionHead";
import { Slider } from "../../Slider";
import type { ModeContext, ModeModule, ModeView } from "../types";

/** Draw one tile by hand; it repeats across the bottle with swap steps for seamless seams. */
function useSeamlessPatternMode({
  marker,
  setMarker,
  say,
}: ModeContext): ModeView {
  // Strokes change on every pointer move, so they live in refs; `redraw` re-renders the canvases.
  const strokes = useRef<Stroke[]>([]);
  const history = useRef<Stroke[][]>([]);
  const [, redraw] = useReducer((v: number) => v + 1, 0);
  const [step, setStep] = useState<Step>(0);
  const [columns, setColumns] = useState(3);
  const [rows, setRows] = useState(2);

  const save = () => history.current.push(strokes.current.slice());

  function startStroke(point: Point) {
    save();
    strokes.current.push({ marker, points: [point] });
    say("");
    redraw();
  }

  function extendStroke(points: Point[]) {
    strokes.current.at(-1)?.points.push(...points);
    redraw();
  }

  function chooseStep(next: Step) {
    setStep(next);
    say("");
  }

  function undo() {
    const previous = history.current.pop();
    if (previous) strokes.current = previous;
    say("");
    redraw();
  }

  function clear() {
    save();
    strokes.current = [];
    say("Tile cleared. Use Undo to bring it back.");
    redraw();
  }

  function clearMarker() {
    save();
    strokes.current = strokes.current.filter((s) => s.marker !== marker);
    say(`${MARKERS[marker].name} cleared. Use Undo to bring it back.`);
    redraw();
  }

  function addSample() {
    save();
    strokes.current = [...strokes.current, ...sampleFlower(marker)];
    say("Added a flower. Swap the pieces and draw between the flowers.");
    redraw();
  }

  const hasStrokes = strokes.current.length > 0;
  const counts = MARKERS.map(
    (_, i) => strokes.current.filter((s) => s.marker === i).length,
  );

  const main = (
    <>
      <div className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-rule-soft px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {STEPS.map((s) => (
            <Button
              key={s.step}
              filled={step === s.step}
              aria-pressed={step === s.step}
              aria-label={s.label}
              onClick={() => chooseStep(s.step)}
            >
              <span className="studio:hidden">{s.short}</span>
              <span className="hidden studio:inline">{s.label}</span>
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <Slider
            label="Columns"
            value={columns}
            min={1}
            max={3}
            step={1}
            format={String}
            onChange={setColumns}
          />
          <Slider
            label="Rows"
            value={rows}
            min={1}
            max={3}
            step={1}
            format={String}
            onChange={setRows}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button onClick={undo} disabled={!history.current.length}>
            Undo
          </Button>
          <Button onClick={addSample}>Add example</Button>
          <Button onClick={clear} disabled={!hasStrokes}>
            Clear all
          </Button>
        </div>
      </div>

      <MarkerPicker
        active={marker}
        counts={counts}
        onPick={setMarker}
        onClearMarker={clearMarker}
      />

      <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
        <div className="aspect-square w-[min(100cqw,100cqh)] bg-white outline outline-ink">
          <DrawCanvas
            strokes={strokes.current}
            step={step}
            onStrokeStart={startStroke}
            onStrokeMove={extendStroke}
          />
        </div>
      </div>

      <p className="m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note text-sub">
        {STEPS[step].instruction}
      </p>
    </>
  );

  const side = (
    <>
      <SectionHead title="Repeat preview" meta={`${columns}×${rows} tiles`} />
      <div className="flex flex-col gap-3 p-3 wide:border-b wide:border-rule-soft">
        <RepeatPreview
          strokes={strokes.current}
          step={step}
          columns={columns}
          rows={rows}
        />
      </div>
    </>
  );

  function payload() {
    const layers = finalLayers(strokes.current, step);
    return layers.length ? { layers } : "Draw something first.";
  }

  return { main, side, payload };
}

export const seamlessPatternMode: ModeModule = {
  tabs: [{ id: "seamless", label: "Seamless Pattern" }],
  use: useSeamlessPatternMode,
};
