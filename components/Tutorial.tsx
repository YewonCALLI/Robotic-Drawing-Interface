'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from './Button';

/**
 * Guide: a short tour that highlights each part of the screen in turn with one line about it.
 * Targets are found by `data-tour` attributes (Studio, Header, MarkerPicker). A step whose
 * target isn't on screen (e.g. a mode without a marker row) is skipped.
 */
type Step = { title: string; body: string; targets: string[] };

const STEPS: Step[] = [
  {
    title: 'Pattern Library',
    body: 'Choose from different pattern generation methods.',
    // The bar is hidden on narrow screens; point at the button that opens it instead.
    targets: ['[data-tour="library"]', '[data-tour="library-toggle"]'],
  },
  {
    title: 'Pattern Parameters',
    body: 'Adjust the scale, density, and repetition of patterns.',
    targets: ['[data-tour="pattern"] > :first-child:not([data-tour="markers"]):not(.stage)'],
  },
  {
    title: 'Marker Selection',
    body: 'Select colors corresponding to physical markers.',
    targets: ['[data-tour="markers"]'],
  },
  {
    title: 'Drawing Canvas',
    body: 'Draw and edit custom patterns directly on the screen.',
    targets: ['[data-tour="pattern"] .stage'],
  },
  {
    title: 'Live Pattern Preview',
    body: 'Preview how the pattern repeats in real time.',
    targets: ['[data-tour="preview"]'],
  },
  {
    title: 'Apply to Bottle',
    body: 'Send the designed pattern to Grasshopper for robotic drawing.',
    targets: ['[data-tour="apply"]'],
  },
];

const GAP = 12; // between the highlight and the card, and the card and the screen edge
const PAD = 4; // highlight padding around the target

function findTarget(step: Step): HTMLElement | null {
  for (const selector of step.targets) {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

/** Put the card below, above, right or left of the target, whichever fits first; else inside it. */
function place(r: DOMRect, w: number, h: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const centredX = clamp(r.left + r.width / 2 - w / 2, GAP, vw - w - GAP);
  const centredY = clamp(r.top + r.height / 2 - h / 2, GAP, vh - h - GAP);
  if (r.bottom + PAD + GAP + h <= vh - GAP) return { left: centredX, top: r.bottom + PAD + GAP };
  if (r.top - PAD - GAP - h >= GAP) return { left: centredX, top: r.top - PAD - GAP - h };
  if (r.right + PAD + GAP + w <= vw - GAP) return { left: r.right + PAD + GAP, top: centredY };
  if (r.left - PAD - GAP - w >= GAP) return { left: r.left - PAD - GAP - w, top: centredY };
  return { left: centredX, top: clamp(r.bottom - h - GAP * 2, GAP, vh - h - GAP) };
}

export function Tutorial({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);

  // On open, keep only the steps whose target is on screen in the current mode.
  useLayoutEffect(() => {
    if (!open) return;
    setSteps(STEPS.filter((s) => findTarget(s)));
    setIndex(0);
  }, [open]);

  const step = steps[index];
  const last = index === steps.length - 1;

  // Track the target's position (window resize, the right column scrolling, layout shifts).
  useLayoutEffect(() => {
    if (!open || !step) return;
    findTarget(step)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const update = () => setRect(findTarget(step)?.getBoundingClientRect() ?? null);
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, step]);

  useLayoutEffect(() => {
    if (!rect || !card.current) return setPos(null);
    setPos(place(rect, card.current.offsetWidth, card.current.offsetHeight));
  }, [rect, index]);

  useEffect(() => {
    if (open) primary.current?.focus();
  }, [open, index, pos === null]);

  const next = useCallback(() => (last ? onClose() : setIndex((i) => i + 1)), [last, onClose]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, next, back]);

  if (!open || !step) return null;

  return (
    <>
      {/* blocks clicks on the app while the tour is open */}
      <div className="fixed inset-0 z-40" aria-hidden="true" />
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-40 rounded-md outline-2 outline-accent transition-all duration-200"
          style={{
            left: rect.left - PAD,
            top: rect.top - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: '0 0 0 200vmax rgb(255 255 255 / 0.8)',
          }}
        />
      )}
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className="fixed z-50 flex w-[300px] max-w-[calc(100vw-24px)] flex-col rounded-md border border-ink bg-white shadow-lg"
        style={pos ?? { left: GAP, top: GAP, visibility: 'hidden' }}
      >
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-ink pr-2.5 pl-3">
          <h2 id="tour-title" className="m-0 text-ui font-semibold text-ink">{step.title}</h2>
          <span className="text-note text-sub tabular-nums">{index + 1} / {steps.length}</span>
        </div>
        <p id="tour-body" className="m-0 px-3 py-3 text-ui leading-relaxed text-body">{step.body}</p>
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-rule-soft p-2.5">
          <div className="flex gap-1" aria-hidden="true">
            {steps.map((_, i) => (
              <span key={i} className={`block size-1.5 rounded-full ${i === index ? 'bg-ink' : 'bg-off'}`} />
            ))}
          </div>
          <div className="flex gap-1.5">
            {!last && <Button onClick={onClose}>Skip</Button>}
            {index > 0 && <Button onClick={back}>Back</Button>}
            <Button ref={primary} filled onClick={next}>
              {last ? 'Start' : 'Next'}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
