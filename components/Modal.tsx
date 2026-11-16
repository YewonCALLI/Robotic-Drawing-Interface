'use client';
import { useEffect, useId, type ReactNode } from 'react';

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  meta?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

/** Dialog shell: closes on Escape or a click outside. */
export function Modal({ open, onClose, title, meta, footer, children }: Props) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-white/80 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-full w-full max-w-[420px] flex-col overflow-y-auto rounded-md border border-ink bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-ink pr-2 pl-3">
          <h2 id={titleId} className="m-0 text-ui font-semibold text-ink">{title}</h2>
          {meta && <span className="text-note text-sub tabular-nums">{meta}</span>}
        </div>
        {children}
        {footer && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-rule-soft p-2.5">{footer}</div>
        )}
      </div>
    </div>
  );
}
