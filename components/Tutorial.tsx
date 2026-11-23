'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

/** Which quadrant sits where in the drawing tile after each swap step. */
const ARRANGEMENTS = {
  draw: ['A', 'B', 'C', 'D'],
  swapX: ['B', 'A', 'D', 'C'],
  swapY: ['D', 'C', 'B', 'A'],
} as const;

type Arrangement = keyof typeof ARRANGEMENTS;

const PAGES: { title: string; body: string; figure?: Arrangement }[] = [
  {
    title: 'Welcome',
    body: 'Draw one square tile here. It repeats into a seamless pattern that wraps around the front of the bottle in Rhino.',
  },
  {
    title: '1. Draw',
    body: 'Pick a marker colour above the tile, then draw in the middle of the cross guides. Each colour is a separate layer the robot draws with that marker — use as many or as few as you like. Not sure where to start? Press Add example.',
    figure: 'draw',
  },
  {
    title: '2. Swap left/right',
    body: 'The left and right halves trade places, so the vertical seam is now in the middle (red line). Draw across it so the repeat connects side to side.',
    figure: 'swapX',
  },
  {
    title: '3. Swap top/bottom',
    body: 'Now the top and bottom trade places too. Draw across the seams where they cross in the middle. Check the Repeat preview on the right as you go.',
    figure: 'swapY',
  },
  {
    title: 'Or weave a pattern',
    body: 'Open Weave in the left bar. Click squares in the Draft to choose which thread is on top, and click the colour chips along its edges to give each thread colour A, B or C. The cloth repeats across the bottle, drawn as hatched threads the robot can follow.',
  },
  {
    title: 'Send to the bottle',
    body: 'Scan the QR code on the studio computer (or type its pairing code), then press Apply to bottle. It appears on the bottle in Rhino a moment later.',
  },
];

function Figure({ arrangement }: { arrangement: Arrangement }) {
  const cells = ARRANGEMENTS[arrangement];
  const swappedX = arrangement !== 'draw';
  const swappedY = arrangement === 'swapY';
  return (
    <svg viewBox="0 0 120 120" className="block size-28" aria-hidden="true">
      <rect x="0.5" y="0.5" width="119" height="119" fill="#fff" stroke="#000" />
      {cells.map((label, i) => (
        <text
          key={label}
          x={i % 2 ? 90 : 30}
          y={i < 2 ? 34 : 94}
          textAnchor="middle"
          className="fill-ink font-en"
          style={{ fontSize: 22, letterSpacing: '-0.046em' }}
        >
          {label}
        </text>
      ))}
      <line x1="60" y1="0" x2="60" y2="120" stroke={swappedX ? '#fa3030' : '#d1d1d1'} strokeDasharray="5 5" />
      <line x1="0" y1="60" x2="120" y2="60" stroke={swappedY ? '#fa3030' : '#d1d1d1'} strokeDasharray="5 5" />
    </svg>
  );
}

export function Tutorial({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [page, setPage] = useState(0);
  const primary = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) setPage(0);
  }, [open]);

  useEffect(() => {
    if (open) primary.current?.focus();
  }, [open, page]);

  const { title, body, figure } = PAGES[page];
  const last = page === PAGES.length - 1;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      meta={`${page + 1} / ${PAGES.length}`}
      footer={
        <>
          <div className="flex gap-1" aria-hidden="true">
            {PAGES.map((_, i) => (
              <span key={i} className={`block size-1.5 rounded-full ${i === page ? 'bg-ink' : 'bg-off'}`} />
            ))}
          </div>
          <div className="flex gap-1.5">
            {!last && <Button onClick={onClose}>Skip</Button>}
            {page > 0 && <Button onClick={() => setPage(page - 1)}>Back</Button>}
            <Button ref={primary} filled onClick={() => (last ? onClose() : setPage(page + 1))}>
              {last ? 'Start drawing' : 'Next'}
            </Button>
          </div>
        </>
      }
    >
      <div className="flex min-h-[200px] flex-col items-center justify-center gap-4 px-5 py-6 text-center">
        {figure ? (
          <Figure arrangement={figure} />
        ) : (
          <p className="m-0 font-en text-[28px] leading-none font-semibold tracking-en text-ink">ITAR 2026</p>
        )}
        <p className="m-0 max-w-[340px] text-ui leading-relaxed text-body">{body}</p>
      </div>
    </Modal>
  );
}
