'use client';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { CENTER, DEFAULT_MARKER, finalLayers, MARKERS, sampleFlower, STEPS, type Point, type Step, type Stroke } from '@/lib/pattern';
import { Button } from './Button';
import { DrawCanvas } from './DrawCanvas';
import { Header } from './Header';
import { MarkerPicker } from './MarkerPicker';
import { RepeatPreview } from './RepeatPreview';
import { usePairing } from '@/hooks/usePairing';
import { PairingDialog } from './PairingDialog';
import { SectionHead } from './SectionHead';
import { Tutorial } from './Tutorial';

const TUTORIAL_SEEN = 'itar2026.tutorialSeen';

type Status = { text: string; alert?: boolean };

export function Studio() {
  // Strokes change on every pointer move, so they live in refs; `redraw` re-renders the canvases.
  const strokes = useRef<Stroke[]>([]);
  const history = useRef<Stroke[][]>([]);
  const [, redraw] = useReducer((v: number) => v + 1, 0);

  const [step, setStep] = useState<Step>(0);
  const [marker, setMarker] = useState(DEFAULT_MARKER);
  const pairing = usePairing();
  const [qrOpen, setQrOpen] = useState(false);
  const closeQr = useCallback(() => setQrOpen(false), []);
  const [status, setStatus] = useState<Status>({ text: '' });
  const [sending, setSending] = useState(false);
  const pairInput = useRef<HTMLInputElement>(null);

  // Show the tutorial on the first visit. Storage can be blocked (private mode), so fail open.
  const [tutorialOpen, setTutorialOpen] = useState(false);
  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(TUTORIAL_SEEN) === '1';
    } catch {}
    if (!seen) setTutorialOpen(true);
  }, []);
  const closeTutorial = useCallback(() => {
    setTutorialOpen(false);
    try {
      localStorage.setItem(TUTORIAL_SEEN, '1');
    } catch {}
  }, []);

  const say = (text: string, alert = false) => setStatus({ text, alert });
  const save = () => history.current.push(strokes.current.slice());

  function startStroke(point: Point) {
    save();
    strokes.current.push({ marker, points: [point] });
    say('');
    redraw();
  }

  function extendStroke(points: Point[]) {
    strokes.current.at(-1)?.points.push(...points);
    redraw();
  }

  function chooseStep(next: Step) {
    setStep(next);
    say('');
  }

  function undo() {
    const previous = history.current.pop();
    if (previous) strokes.current = previous;
    say('');
    redraw();
  }

  function clear() {
    save();
    strokes.current = [];
    say('Tile cleared. Use Undo to bring it back.');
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
    say('Added a flower. Swap the pieces and draw between the flowers.');
    redraw();
  }

  /* PNG export (disabled) — see exportPNG in lib/pattern.ts
  function exportImage() {
    exportPNG(strokes.current, step, (message) => say(message));
  }
  */

  async function apply() {
    if (sending) return;
    const key = pairing.code.trim();
    if (!key) {
      say('Enter the pairing code first.', true);
      pairInput.current?.focus();
      return;
    }
    const layers = finalLayers(strokes.current, step);
    if (!layers.length) {
      say('Draw something first.', true);
      return;
    }
    setSending(true);
    say('Sending pattern…');
    try {
      const response = await fetch('/api/pattern', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Pattern-Key': key },
        body: JSON.stringify({ schema: 2, center: CENTER, layers }),
      });
      const result = (await response.json().catch(() => ({}))) as { version?: number; error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not send the pattern.');
      const names = layers.map((l) => MARKERS[l.marker].name).join(', ');
      say(`Pattern ${result.version} sent (${names}). It will appear on the bottle in Rhino.`);
    } catch (error) {
      say(error instanceof Error && error.message ? error.message : 'Check the connection.', true);
    } finally {
      setSending(false);
    }
  }

  const hasStrokes = strokes.current.length > 0;
  const counts = MARKERS.map((_, i) => strokes.current.filter((s) => s.marker === i).length);

  return (
    // The whole app is locked to the screen height on every device; only the drawing stage flexes.
    <div className="grid h-dvh grid-rows-[44px_minmax(0,1fr)] overflow-hidden">
      <Header sending={sending} onApply={apply} onGuide={() => setTutorialOpen(true)} />
      <Tutorial open={tutorialOpen} onClose={closeTutorial} />
      <PairingDialog open={qrOpen} onClose={closeQr} code={pairing.code} tabletUrl={pairing.tabletUrl} />

      <div className="flex min-h-0 flex-col wide:grid wide:grid-cols-[minmax(0,1fr)_min(320px,38vw)]">
        <section aria-label="Draw tile" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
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
            <div className="flex flex-wrap items-center gap-1.5">
              <Button onClick={undo} disabled={!history.current.length}>Undo</Button>
              <Button onClick={addSample}>Add example</Button>
              <Button onClick={clear} disabled={!hasStrokes}>Clear all</Button>
            </div>
          </div>

          <MarkerPicker active={marker} counts={counts} onPick={setMarker} onClearMarker={clearMarker} />

          <div className="stage flex min-h-0 flex-1 items-center justify-center p-3 studio:p-8">
            <div className="aspect-square w-[min(100cqw,100cqh)] bg-white outline outline-ink">
              <DrawCanvas strokes={strokes.current} step={step} onStrokeStart={startStroke} onStrokeMove={extendStroke} />
            </div>
          </div>

          <p className="m-0 min-h-[29px] shrink-0 border-t border-rule-soft px-3 py-1.5 text-note text-sub">
            {STEPS[step].instruction}
          </p>
        </section>

        {/* portrait: a two-up strip under the stage; wide: the right column */}
        <aside className="grid min-w-0 shrink-0 grid-cols-2 border-t border-ink wide:block wide:min-h-0 wide:overflow-y-auto wide:border-t-0 wide:border-l">
          <div className="min-w-0 border-r border-rule-soft wide:border-r-0">
            <SectionHead title="Repeat preview" meta="Horizontal · vertical seams" />
            <div className="p-3 wide:border-b wide:border-rule-soft">
              <RepeatPreview strokes={strokes.current} step={step} />
            </div>
          </div>

          <div className="min-w-0">
          <SectionHead title="Connection" />
          <div className="grid gap-1.5 p-3 wide:border-b wide:border-rule-soft">
            <label htmlFor="pair" className="text-ink">Pairing code</label>
            <input
              ref={pairInput}
              id="pair"
              type="password"
              autoComplete="off"
              placeholder="From the studio computer"
              value={pairing.code}
              onChange={(e) => pairing.setCode(e.target.value)}
              className="h-9 w-full rounded-md border border-ink bg-white px-2.5 text-ui text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent studio:h-8"
            />
            {pairing.local && (
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-note text-sub">Filled in on this computer</span>
                <Button onClick={() => setQrOpen(true)}>Tablet QR</Button>
              </div>
            )}
            <p role="status" className={`m-0 min-h-[1.4em] text-note ${status.alert ? 'text-accent' : 'text-sub'}`}>
              {status.text}
            </p>
          </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
