import type { BuilderDocument } from '../core/types';
import { NodeView } from './NodeView';

interface ViewportProps {
  doc: BuilderDocument;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function Viewport({ doc, selectedId, onSelect }: ViewportProps) {
  return (
    <div className="viewport" onClick={() => onSelect(doc.root.id)}>
      <div className="viewport-canvas">
        <NodeView
          node={doc.root}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      </div>
      <span className="viewport-badge">Preview</span>
    </div>
  );
}
