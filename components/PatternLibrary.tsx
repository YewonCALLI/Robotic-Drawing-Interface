import type { Preset } from '@/lib/patterns';
import { Tile } from './Tile';

type Props = {
  library: Preset[];
  activeId: string;
  onChoose: (preset: Preset) => void;
  onCreate: () => void;
  onDeleteActive: () => void;
  imageURL: string;
  imageName: string;
  onPickImage: () => void;
};

export function PatternLibrary({ library, activeId, onChoose, onCreate, onDeleteActive, imageURL, imageName, onPickImage }: Props) {
  const active = library.find((p) => p.id === activeId);

  return (
    <aside className="col col-left">
      <div className="glyph-grid">
        {library.map((p) => (
          <button key={p.id} className={'glyph ' + (p.id === activeId ? 'on' : '')} onClick={() => onChoose(p)}>
            <span className="glyph-art">
              <Tile preset={p} />
            </span>
            <span className="glyph-name">{p.name}</span>
          </button>
        ))}
      </div>

      <div className="btn-row">
        <button onClick={onCreate}>New</button>
        <button onClick={onDeleteActive} disabled={active?.kind !== 'SAVED'}>
          Delete
        </button>
      </div>

      <div className="section-head">
        <h2>Source</h2>
      </div>
      <div className="source" role="button" tabIndex={0} onClick={onPickImage} onKeyDown={(e) => e.key === 'Enter' && onPickImage()}>
        {imageURL ? (
          <img src={imageURL} alt="Source" />
        ) : (
          <div className="mini-still">
            <div />
            <span />
          </div>
        )}
        <span>{imageName}</span>
      </div>
      <div className="btn-row">
        <button onClick={onPickImage}>Upload image</button>
      </div>
    </aside>
  );
}
