import { useMemo, useState, type MouseEvent } from 'react';
import { resolveNodeDef } from '../core/registry';
import type { SceneNode } from '../core/types';
import { categoryGlyph } from './ElementPalette';
import type { SelectModifiers } from './NodeView';

interface HierarchyPanelProps {
  root: SceneNode;
  selectedIds: string[];
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  onToggleCollapsed: (id: string) => void;
  onCopy?: () => void;
  onPaste?: () => void;
  canPaste?: boolean;
}

interface TreeRowProps {
  node: SceneNode;
  depth: number;
  selectedIds: string[];
  searching: boolean;
  isVisible: (node: SceneNode) => boolean;
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  onToggleCollapsed: (id: string) => void;
}

function TreeRow({ node, depth, selectedIds, searching, isVisible, onSelect, onToggleCollapsed }: TreeRowProps) {
  const def = resolveNodeDef(node.type);
  const visibleChildren = node.children.filter(isVisible);
  const hasChildren = visibleChildren.length > 0;
  const collapsed = !searching && Boolean(node.editor?.collapsed);
  const isSelected = selectedIds.includes(node.id);

  const handleClick = (event: MouseEvent) => {
    onSelect(node.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
  };

  return (
    <li>
      <div
        className={`tree-row${isSelected ? ' is-selected' : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={handleClick}
      >
        <button
          type="button"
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
          {visibleChildren.map((child) => (
            <TreeRow
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedIds={selectedIds}
              searching={searching}
              isVisible={isVisible}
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
  selectedIds,
  onSelect,
  onToggleCollapsed,
  onCopy,
  onPaste,
  canPaste = false,
}: HierarchyPanelProps) {
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';

  const isVisible = useMemo(() => {
    if (!searching) return (_node: SceneNode) => true;
    const needle = query.trim().toLowerCase();
    const matches = (node: SceneNode) =>
      node.name.toLowerCase().includes(needle) ||
      resolveNodeDef(node.type).label.toLowerCase().includes(needle);
    const visible = new Set<string>();
    const walk = (node: SceneNode): boolean => {
      const self = matches(node);
      const childVisible = node.children.map(walk);
      if (self || childVisible.some(Boolean)) {
        visible.add(node.id);
        return true;
      }
      return false;
    };
    walk(root);
    return (node: SceneNode) => visible.has(node.id);
  }, [query, root, searching]);

  return (
    <section className="panel-section hierarchy">
      <div className="hierarchy-header">
        <h2 className="panel-title">Hierarchy</h2>
        {(onCopy || onPaste) && (
          <div className="hierarchy-actions">
            {onCopy && (
              <button type="button" className="button ghost hierarchy-action" disabled={selectedIds.length === 0} onClick={onCopy}>
                Copy
              </button>
            )}
            {onPaste && (
              <button type="button" className="button ghost hierarchy-action" disabled={!canPaste} onClick={onPaste}>
                Paste
              </button>
            )}
          </div>
        )}
      </div>
      <div className="hierarchy-search">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search nodes…"
          aria-label="Search hierarchy"
        />
        {searching && (
          <button type="button" className="hierarchy-search-clear" onClick={() => setQuery('')} aria-label="Clear search">
            ×
          </button>
        )}
      </div>
      <ul className="tree">
        {isVisible(root) && (
          <TreeRow
            node={root}
            depth={0}
            selectedIds={selectedIds}
            searching={searching}
            isVisible={isVisible}
            onSelect={onSelect}
            onToggleCollapsed={onToggleCollapsed}
          />
        )}
      </ul>
      {searching && !isVisible(root) && <p className="hierarchy-no-results">No matching nodes.</p>}
    </section>
  );
}
