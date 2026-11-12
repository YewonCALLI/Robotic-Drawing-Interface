import { ArrowDownToLine } from 'lucide-react';

type Props = {
  onOpenStudio: () => void;
  onOpenProject: () => void;
  onSaveProject: () => void;
  onExport: () => void;
};

export function Header({ onOpenStudio, onOpenProject, onSaveProject, onExport }: Props) {
  return (
    <header className="topbar">
      <div className="topbar-group">
        <button className="btn" onClick={onOpenStudio}>Python studio</button>
      </div>
      <div className="topbar-group">
        <button className="btn hide-sm" onClick={onOpenProject}>Open</button>
        <button className="btn" onClick={onSaveProject}>Save</button>
        <button className="btn primary" onClick={onExport} aria-label="Export image">
          <ArrowDownToLine size={14} />
          <span className="hide-sm">Export image</span>
        </button>
      </div>
    </header>
  );
}
