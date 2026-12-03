'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CENTER, DEFAULT_MARKER, MARKERS } from '@/lib/pattern';
import { Button } from './Button';
import { Header } from './Header';
import { ModeBoundary } from './ModeBoundary';
import { ModeSidebar } from './ModeSidebar';
import { MODES, TABS } from './modes';
import { usePairing } from '@/hooks/usePairing';
import { PairingDialog } from './PairingDialog';
import { SectionHead } from './SectionHead';
import { Tutorial } from './Tutorial';

const TUTORIAL_SEEN = 'itar2026.tutorialSeen';
/** Same as the `wide` variant in globals.css: the patterns bar fits beside the stage. */
const WIDE = '(min-width: 860px), (orientation: landscape) and (min-width: 560px)';

type Status = { text: string; alert?: boolean };

export function Studio() {
  const [marker, setMarker] = useState(DEFAULT_MARKER);
  const [mode, setMode] = useState(TABS[0].id);
  const pairing = usePairing();
  const [qrOpen, setQrOpen] = useState(false);
  const closeQr = useCallback(() => setQrOpen(false), []);
  const [status, setStatus] = useState<Status>({ text: '' });
  const [sending, setSending] = useState(false);
  const pairInput = useRef<HTMLInputElement>(null);

  // The patterns bar starts open where it fits beside the stage, closed where it would cover it.
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => setNavOpen(window.matchMedia(WIDE).matches), []);
  function pick(next: string) {
    setMode(next);
    say('');
    if (!window.matchMedia(WIDE).matches) setNavOpen(false);
  }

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
  // Every mode's hook runs on every render (MODES never changes, so the hook order is stable);
  // inactive modes keep their state so switching tabs loses nothing.
  const views = MODES.map((m) => m.use({ active: m.tabs.some((t) => t.id === mode) ? mode : null, marker, setMarker, say }));
  const view = views[MODES.findIndex((m) => m.tabs.some((t) => t.id === mode))];
  const label = TABS.find((t) => t.id === mode)?.label ?? '';

  async function apply() {
    if (sending) return;
    const key = pairing.code.trim();
    if (!key) {
      say('Enter the pairing code first.', true);
      pairInput.current?.focus();
      return;
    }
    const payload = view.payload();
    if (typeof payload === 'string') {
      say(payload, true);
      return;
    }
    const { layers, aspect, size } = payload;
    setSending(true);
    say('Sending pattern…');
    try {
      const response = await fetch('/api/pattern', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Pattern-Key': key },
        body: JSON.stringify({ schema: 2, center: CENTER, layers, ...(aspect ? { aspect } : {}), ...(size ? { size } : {}) }),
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

  return (
    // The whole app is locked to the screen height on every device; only the drawing stage flexes.
    <div className="grid h-dvh grid-rows-[44px_minmax(0,1fr)] overflow-hidden">
      <Header
        sending={sending}
        onApply={apply}
        onGuide={() => setTutorialOpen(true)}
        current={label}
        navOpen={navOpen}
        onToggleNav={() => setNavOpen((o) => !o)}
      />
      <Tutorial open={tutorialOpen} onClose={closeTutorial} />
      <PairingDialog open={qrOpen} onClose={closeQr} code={pairing.code} tabletUrl={pairing.tabletUrl} />

      <div className="relative flex min-h-0">
        {navOpen && (
          <>
            {/* narrow screens: the bar slides over the stage; tap outside to close */}
            <div aria-hidden className="absolute inset-0 z-10 bg-ink/20 wide:hidden" onClick={() => setNavOpen(false)} />
            <div data-tour="library" className="absolute inset-y-0 left-0 z-20 border-r border-ink shadow-lg wide:static wide:shadow-none">
              <ModeSidebar mode={mode} onPick={pick} />
            </div>
          </>
        )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col wide:grid wide:grid-cols-[minmax(0,1fr)_min(320px,38vw)]">
        <section aria-label="Pattern" data-tour="pattern" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <ModeBoundary key={mode} name={label}>{view.main}</ModeBoundary>
        </section>

        {/* portrait: a two-up strip under the stage; wide: the right column */}
        <aside className="grid min-w-0 shrink-0 grid-cols-2 border-t border-ink wide:block wide:min-h-0 wide:overflow-y-auto wide:border-t-0 wide:border-l">
          <div data-tour="preview" className="min-w-0 border-r border-rule-soft wide:border-r-0">
            <ModeBoundary key={mode} name={label}>{view.side}</ModeBoundary>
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
                <span className="hidden text-note text-sub studio:inline">Filled in on this computer</span>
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
    </div>
  );
}
