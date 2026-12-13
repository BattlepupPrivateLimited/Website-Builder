import { resolveNodeDef } from '../core/registry';
import type { SceneNode } from '../core/types';
import { categoryGlyph } from './ElementPalette';

interface HierarchyPanelProps {
  root: SceneNode;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleCollapsed: (id: string) => void;
}

interface TreeRowProps {
  node: SceneNode;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleCollapsed: (id: string) => void;
}

function TreeRow({ node, depth, selectedId, onSelect, onToggleCollapsed }: TreeRowProps) {
  const def = resolveNodeDef(node.type);
  const hasChildren = node.children.length > 0;
  const collapsed = Boolean(node.editor?.collapsed);
  const isSelected = node.id === selectedId;

  return (
    <li>
      <div
        className={`tree-row${isSelected ? ' is-selected' : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={() => onSelect(node.id)}
      >
        <button
          className={`tree-toggle${hasChildren ? '' : ' is-empty'}`}
          onClick={(event) => {
            event.stopPropagation();
            if (hasChildren) onToggleCollapsed(node.id);
          }}
          aria-label={collapsed ? 'Expand' : 'Collapse'}
        >
          {hasChildren ? (collapsed ? '▸' : '▾') : '·'}
        </button>
        <span className="tree-glyph">{categoryGlyph(def.category)}</span>
        <span className="tree-label">{node.name}</span>
        <span className="tree-type">{def.label}</span>
      </div>
      {hasChildren && !collapsed && (
        <ul className="tree-children">
          {node.children.map((child) => (
            <TreeRow
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
              onToggleCollapsed={onToggleCollapsed}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function HierarchyPanel({
  root,
  selectedId,
  onSelect,
  onToggleCollapsed,
}: HierarchyPanelProps) {
  return (
    <section className="panel-section hierarchy">
      <h2 className="panel-title">Hierarchy</h2>
      <ul className="tree">
        <TreeRow
          node={root}
          depth={0}
          selectedId={selectedId}
          onSelect={onSelect}
          onToggleCollapsed={onToggleCollapsed}
        />
      </ul>
    </section>
  );
}
