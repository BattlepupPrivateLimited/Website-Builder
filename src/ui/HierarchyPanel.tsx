import { useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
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
  /** Controlled search query (App owns it so shift-ranges match the visible rows). */
  query?: string;
  onQueryChange?: (query: string) => void;
}

/**
 * All rendered child lists of a node: regular children plus component-slot
 * children (SPEC-0002: slot-supplied nodes are real, editable page nodes
 * shown under their instance).
 */
export function hierarchyChildren(node: SceneNode): SceneNode[] {
  const children = [...node.children];
  if (node.component?.slots) {
    for (const slotChildren of Object.values(node.component.slots)) children.push(...slotChildren);
  }
  return children;
}

/**
 * Ids the hierarchy currently shows, in display order: collapsed subtrees
 * hidden normally; while searching, matches plus their ancestors AND
 * descendants (standard tree-filter semantics).
 */
export function visibleHierarchyIds(root: SceneNode, query: string): string[] {
  const needle = query.trim().toLowerCase();
  const ids: string[] = [];
  if (!needle) {
    const walk = (node: SceneNode): void => {
      ids.push(node.id);
      if (!node.editor?.collapsed) hierarchyChildren(node).forEach(walk);
    };
    walk(root);
    return ids;
  }
  const matches = (node: SceneNode) =>
    node.name.toLowerCase().includes(needle) ||
    resolveNodeDef(node.type).label.toLowerCase().includes(needle);
  const visible = new Set<string>();
  const addSubtree = (node: SceneNode): void => {
    visible.add(node.id);
    hierarchyChildren(node).forEach(addSubtree);
  };
  const walk = (node: SceneNode): boolean => {
    if (matches(node)) {
      addSubtree(node);
      return true;
    }
    const childVisible = hierarchyChildren(node).map(walk).some(Boolean);
    if (childVisible) visible.add(node.id);
    return childVisible;
  };
  walk(root);
  const collect = (node: SceneNode): void => {
    if (visible.has(node.id)) ids.push(node.id);
    hierarchyChildren(node).forEach(collect);
  };
  collect(root);
  return ids;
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
  const allChildren = hierarchyChildren(node);
  const visibleChildren = searching ? allChildren.filter(isVisible) : allChildren;
  const hasChildren = allChildren.length > 0;
  const collapsed = !searching && Boolean(node.editor?.collapsed);
  const isSelected = selectedIds.includes(node.id);

  const handleClick = (event: MouseEvent) => {
    onSelect(node.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
  };
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelect(node.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
  };

  return (
    <li
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasChildren ? !collapsed : undefined}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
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
          aria-expanded={hasChildren ? !collapsed : undefined}
        >
          {hasChildren ? (collapsed ? '▸' : '▾') : '·'}
        </button>
        <span className="tree-glyph">{categoryGlyph(def.category)}</span>
        <span className="tree-label">{node.name}</span>
        <span className="tree-type">{def.label}</span>
      </div>
      {hasChildren && !collapsed && (
        <ul className="tree-children" role="group">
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
  query: controlledQuery,
  onQueryChange,
}: HierarchyPanelProps) {
  const [internalQuery, setInternalQuery] = useState('');
  const query = controlledQuery ?? internalQuery;
  const setQuery = onQueryChange ?? setInternalQuery;
  const searching = query.trim() !== '';

  const visibleIds = useMemo(() => new Set(visibleHierarchyIds(root, query)), [root, query]);
  const isVisible = (node: SceneNode) => visibleIds.has(node.id);
  const canCopy = selectedIds.some((id) => id !== root.id);

  return (
    <section className="panel-section hierarchy">
      <div className="hierarchy-header">
        <h2 className="panel-title">Hierarchy</h2>
        {(onCopy || onPaste) && (
          <div className="hierarchy-actions">
            {onCopy && (
              <button type="button" className="button ghost hierarchy-action" disabled={!canCopy} onClick={onCopy}>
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
      <ul className="tree" role="tree" aria-label="Hierarchy">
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
