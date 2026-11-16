import { Button } from './Button';

type Props = {
  sending: boolean;
  onApply: () => void;
  onGuide: () => void;
  // onExport: () => void;
  // canExport: boolean;
};

export function Header({ sending, onApply, onGuide }: Props) {
  return (
    <header className="sticky top-0 z-10 flex h-11 items-center justify-between gap-2.5 border-b border-ink bg-white pr-2.5 pl-3">
      <h1 className="m-0 font-en text-lg font-semibold studio:text-xl tracking-en whitespace-nowrap text-ink">ITAR 2026</h1>
      <div className="flex items-center gap-1.5">
        <Button onClick={onGuide}>Guide</Button>
        {/* PNG export (disabled)
        <Button onClick={onExport} disabled={!canExport}>Export PNG</Button>
        */}
        <Button filled onClick={onApply} disabled={sending}>
          Apply to bottle
        </Button>
      </div>
    </header>
  );
}
