import { Button } from './Button';

type Props = {
  sending: boolean;
  onApply: () => void;
  onGuide: () => void;
  /** The open pattern's name, shown on the button that shows/hides the patterns bar. */
  current: string;
  navOpen: boolean;
  onToggleNav: () => void;
};

export function Header({ sending, onApply, onGuide, current, navOpen, onToggleNav }: Props) {
  return (
    <header className="sticky top-0 z-30 flex h-11 items-center justify-between gap-2.5 border-b border-ink bg-white pr-2.5 pl-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <Button
          filled={navOpen}
          aria-expanded={navOpen}
          aria-label={navOpen ? 'Hide patterns' : 'Show patterns'}
          onClick={onToggleNav}
          data-tour="library-toggle"
          className="min-w-0 gap-1.5 px-2.5"
        >
          <span aria-hidden>☰</span>
          <span className="truncate">{current}</span>
        </Button>
        <h1 className="m-0 hidden font-en text-lg font-semibold studio:block studio:text-xl tracking-en whitespace-nowrap text-ink">DiWYKu</h1>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button onClick={onGuide}>Guide</Button>
        <Button filled onClick={onApply} disabled={sending} data-tour="apply">
          Apply to bottle
        </Button>
      </div>
    </header>
  );
}
