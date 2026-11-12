import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { Lines } from '@/lib/patterns';

type Props = {
  code: string;
  onCodeChange: (code: string) => void;
  name: string;
  onNameChange: (name: string) => void;
  seed: number;
  onSeedChange: (seed: number) => void;
  /** Strokes to draw in the live tile preview. */
  previewLines: Lines;
  result: Lines | null;
  error: string;
  busy: boolean;
  onRun: () => void;
  onSave: () => void;
  onClose: () => void;
};

export function PythonStudio(props: Props) {
  const { code, onCodeChange, name, onNameChange, seed, onSeedChange, previewLines, result, error, busy, onRun, onSave, onClose } = props;
  const preview = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = preview.current;
    if (!cv) return;
    cv.width = 200;
    cv.height = 200;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#f5f5f5';
    ctx.fillRect(0, 0, 200, 200);
    ctx.strokeStyle = '#222222';
    ctx.lineWidth = 1.2;
    for (const line of previewLines) {
      ctx.beginPath();
      line.forEach((p, i) => (i ? ctx.lineTo(p[0] * 2, p[1] * 2) : ctx.moveTo(p[0] * 2, p[1] * 2)));
      ctx.stroke();
    }
  }, [previewLines]);

  // Tab inserts four spaces instead of moving focus.
  function handleTab(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart;
    onCodeChange(code.slice(0, start) + '    ' + code.slice(el.selectionEnd));
    requestAnimationFrame(() => {
      el.selectionStart = el.selectionEnd = start + 4;
    });
  }

  return (
    <div className="editor-backdrop">
      <section className="editor-modal" role="dialog" aria-modal="true" aria-label="Python pattern studio">
        <div className="editor-heading">
          <h2>Python studio</h2>
          <button className="btn icon" aria-label="Close editor" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div className="editor-body">
          <div className="code-panel">
            <div className="file-tab">
              pattern.py
            </div>
            <div className="code-field">
              <div aria-hidden="true">
                {code.split('\n').map((_, i) => (
                  <span key={i}>{i + 1}</span>
                ))}
              </div>
              <textarea
                spellCheck={false}
                aria-label="Python source code"
                disabled={busy}
                value={code}
                onChange={(e) => onCodeChange(e.target.value)}
                onKeyDown={handleTab}
              />
            </div>
            <div className="code-bottom">
              <button className="btn primary" onClick={onRun} disabled={busy}>
                {busy ? 'Running…' : 'Run'}
              </button>
            </div>
            {error && (
              <pre className="error" role="alert">
                {error}
              </pre>
            )}
          </div>

          <div className="editor-preview">
            <canvas ref={preview} />
            <label>
              Preset name
              <input value={name} onChange={(e) => onNameChange(e.target.value)} placeholder="Name your pattern" />
            </label>
            <label>
              Random seed
              <input type="number" disabled={busy} value={seed} onChange={(e) => onSeedChange(Number(e.target.value))} />
            </label>
            <button className="btn primary wide" onClick={onSave} disabled={!result || busy}>
              Save to library
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
