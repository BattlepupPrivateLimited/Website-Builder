import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { DropZone } from '../core/document';
import { resolveNodeDef } from '../core/registry';
import type { SceneNode } from '../core/types';
import { categoryGlyph, elementTint } from './element-visuals';
import type { SelectModifiers } from './NodeView';

type MoveOp = 'up' | 'down' | 'indent' | 'outdent';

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
  /** Drag rows to reorder/reparent the selection set (M6 #39). */
  onMoveNodes?: (ids: string[], targetId: string, zone: DropZone) => void;
  /** Alt+Arrow keyboard moves (M6 #39); pointer moves are drag-only (owner, post-M6). */
  onMoveOp?: (id: string, op: MoveOp) => void;
  /** Expand/collapse all (M6 #39). */
  onExpandAll?: (collapsed: boolean) => void;
  /** Grandfathered constraint warnings by node id (M6 #38). */
  violations?: ReadonlyMap<string, string>;
  /** Toggle editor visibility for a node (eye control on each row). */
  onToggleHidden?: (id: string) => void;
  /** Node ids whose effective display is none in the active scope. */
  breakpointHiddenIds?: ReadonlySet<string>;
  /** Node ids whose effective pointer-events is none (click-through) in scope. */
  clickThroughIds?: ReadonlySet<string>;
  /** Drop indicator owned by an external drag (palette/component insertion). */
  externalDropTarget?: { id: string; zone: DropZone } | null;
  /** Right-click quick actions (arrange menu). */
  onNodeContextMenu?: (id: string, x: number, y: number) => void;
  /** Add/kebab menus rendered in the header (App owns their actions). */
  headerMenus?: ReactNode;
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
    resolveNodeDef(node.type).label.toLowerCase().includes(needle) ||
    (node.editor?.groups ?? []).some((group) => group.toLowerCase().includes(needle));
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

function escapeAttrValue(value: string): string {
  return value.replace(/["\\]/g, (ch) => `\\${ch}`);
}

/** Zone from pointer Y within a rect: top third before, bottom third after, else inside. */
export function zoneFromPointer(clientY: number, rect: { top: number; height: number }): DropZone {
  const relative = (clientY - rect.top) / Math.max(1, rect.height);
  if (relative < 1 / 3) return 'before';
  if (relative > 2 / 3) return 'after';
  return 'inside';
}

interface TreeRowProps {
  node: SceneNode;
  depth: number;
  selectedIds: string[];
  searching: boolean;
  isVisible: (node: SceneNode) => boolean;
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  onToggleCollapsed: (id: string) => void;
  onMoveOp?: HierarchyPanelProps['onMoveOp'];
  violations?: ReadonlyMap<string, string>;
  onToggleHidden?: (id: string) => void;
  breakpointHiddenIds?: ReadonlySet<string>;
  clickThroughIds?: ReadonlySet<string>;
  onNodeContextMenu?: (id: string, x: number, y: number) => void;
  dropTarget?: { id: string; zone: DropZone } | null;
  onRowPointerDown?: (node: SceneNode, event: ReactPointerEvent) => void;
  /** Roving tabindex: exactly one tree row is in the page tab order. */
  tabbableId: string | null;
  onFocusRow: (id: string) => void;
}

function TreeRow({
  node,
  depth,
  selectedIds,
  searching,
  isVisible,
  onSelect,
  onToggleCollapsed,
  onMoveOp,
  violations,
  onToggleHidden,
  breakpointHiddenIds,
  clickThroughIds,
  onNodeContextMenu,
  dropTarget,
  onRowPointerDown,
  tabbableId,
  onFocusRow,
}: TreeRowProps) {
  const def = resolveNodeDef(node.type);
  const allChildren = hierarchyChildren(node);
  const visibleChildren = searching ? allChildren.filter(isVisible) : allChildren;
  const hasChildren = allChildren.length > 0;
  const collapsed = !searching && Boolean(node.editor?.collapsed);
  const isSelected = selectedIds.includes(node.id);
  const hidden = Boolean(node.editor?.hidden);
  const bpHidden = breakpointHiddenIds?.has(node.id) ?? false;
  const clickThrough = clickThroughIds
    ? clickThroughIds.has(node.id)
    : node.props['pointer-events'] === 'none';
  const warning = violations?.get(node.id);
  const dropZone = dropTarget?.id === node.id ? dropTarget.zone : null;

  const handleClick = (event: MouseEvent) => {
    // Move focus onto the clicked row: leaving it in an editor input would
    // route Ctrl+Z to native input undo instead of editor history.
    (event.currentTarget as HTMLElement).closest<HTMLElement>('[role="treeitem"]')?.focus();
    onFocusRow(node.id);
    onSelect(node.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
  };
  /** Standard tree keys (APG): move, expand/collapse, jump to parent/child. */
  const handleTreeNavigation = (event: KeyboardEvent): boolean => {
    const keys = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key) || event.altKey) return false;
    const current = event.currentTarget as HTMLElement;
    const tree = current.closest('[role="tree"]');
    if (!tree) return false;
    const rows = [...tree.querySelectorAll<HTMLElement>('[role="treeitem"]')];
    const index = rows.indexOf(current);
    if (index < 0) return false;

    let next: HTMLElement | null = null;
    if (event.key === 'ArrowDown') next = rows[index + 1] ?? null;
    else if (event.key === 'ArrowUp') next = rows[index - 1] ?? null;
    else if (event.key === 'Home') next = rows[0] ?? null;
    else if (event.key === 'End') next = rows[rows.length - 1] ?? null;
    else if (event.key === 'ArrowRight') {
      if (hasChildren && collapsed) {
        event.preventDefault();
        onToggleCollapsed(node.id);
        return true;
      }
      const following = rows[index + 1];
      if (following && current.contains(following)) next = following;
    } else if (event.key === 'ArrowLeft') {
      if (hasChildren && !collapsed && !searching) {
        event.preventDefault();
        onToggleCollapsed(node.id);
        return true;
      }
      next = current.parentElement?.closest<HTMLElement>('[role="treeitem"]') ?? null;
    }
    event.preventDefault();
    next?.focus();
    return true;
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    // Keys pressed on the row's own buttons belong to those buttons.
    if (
      event.target !== event.currentTarget &&
      (event.target as HTMLElement).closest('button, input, select, textarea, a')
    ) {
      return;
    }
    if (handleTreeNavigation(event)) return;
    if (event.altKey && onMoveOp) {
      const op: MoveOp | null =
        event.key === 'ArrowUp'
          ? 'up'
          : event.key === 'ArrowDown'
            ? 'down'
            : event.key === 'ArrowLeft'
              ? 'outdent'
              : event.key === 'ArrowRight'
                ? 'indent'
                : null;
      if (op) {
        event.preventDefault();
        event.stopPropagation();
        onMoveOp(node.id, op);
        return;
      }
    }
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelect(node.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
  };

  return (
    <li
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasChildren ? !collapsed : undefined}
      tabIndex={node.id === tabbableId ? 0 : -1}
      data-tree-id={node.id}
      onKeyDown={handleKeyDown}
      onFocus={(event) => {
        if (event.target === event.currentTarget) onFocusRow(node.id);
      }}
    >
      <div
        className={`tree-row${isSelected ? ' is-selected' : ''}${hidden ? ' is-hidden' : ''}${bpHidden ? ' is-bp-hidden' : ''}${dropZone ? ` is-drop-${dropZone}` : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={handleClick}
        onPointerDown={(event) => onRowPointerDown?.(node, event)}
        onContextMenu={(event) => {
          if (!onNodeContextMenu) return;
          event.preventDefault();
          event.stopPropagation();
          onNodeContextMenu(node.id, event.clientX, event.clientY);
        }}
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
        <span className="tree-glyph" style={{ color: elementTint(node.type, 68) }}>
          {categoryGlyph(def.category)}
        </span>
        <span className="tree-label">
          {node.editor?.uniqueName ? '%' : ''}
          {node.name}
        </span>
        {warning && (
          <span className="tree-warning" title={warning} aria-label={`Nesting warning: ${warning}`}>
            ⚠
          </span>
        )}
        <span className="tree-type">{def.label}</span>
        {node.editor?.groups?.[0] && <span className="tree-group">{node.editor.groups[0]}</span>}
        {clickThrough && (
          <span className="tree-group" title="Clicks pass through (pointer-events: none)">
            click-through
          </span>
        )}
        {bpHidden && (
          <span className="tree-group" title="Hidden at the active breakpoint (display: none)">
            display:none
          </span>
        )}
        {node.actions?.length ? (
          <span className="tree-connections" title={`${node.actions.length} connection${node.actions.length === 1 ? '' : 's'}`}>
            <span aria-hidden>⚡</span>
            <span className="sr-only">
              has {node.actions.length} connection{node.actions.length === 1 ? '' : 's'}
            </span>
          </span>
        ) : null}
        {onToggleHidden && (
          <button
            type="button"
            className={`tree-visibility${hidden ? ' is-hidden' : ''}`}
            aria-label={hidden ? `Show ${node.name} in editor` : `Hide ${node.name} in editor (still exports)`}
            aria-pressed={!hidden}
            title={hidden ? 'Show in editor' : 'Hide in editor (still exports)'}
            onClick={(event) => {
              event.stopPropagation();
              onToggleHidden(node.id);
            }}
          >
            <span aria-hidden>{hidden ? '◌' : '◉'}</span>
          </button>
        )}
        {onRowPointerDown && (
          <span className="tree-drag-handle" aria-hidden title="Drag to reorder">
            ⠿
          </span>
        )}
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
              onMoveOp={onMoveOp}
              violations={violations}
              onToggleHidden={onToggleHidden}
              breakpointHiddenIds={breakpointHiddenIds}
              clickThroughIds={clickThroughIds}
              onNodeContextMenu={onNodeContextMenu}
              dropTarget={dropTarget}
              onRowPointerDown={onRowPointerDown}
              tabbableId={tabbableId}
              onFocusRow={onFocusRow}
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
  onMoveNodes,
  onMoveOp,
  onExpandAll,
  violations,
  onToggleHidden,
  breakpointHiddenIds,
  clickThroughIds,
  externalDropTarget,
  onNodeContextMenu,
  headerMenus,
}: HierarchyPanelProps) {
  const [internalQuery, setInternalQuery] = useState('');
  const query = controlledQuery ?? internalQuery;
  const setQuery = onQueryChange ?? setInternalQuery;
  const searching = query.trim() !== '';
  const [dropTarget, setDropTarget] = useState<{ id: string; zone: DropZone } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const dragRef = useRef<{ ids: string[]; startX: number; startY: number; active: boolean } | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  // A drag owns window listeners; unmounting mid-drag must release them.
  useEffect(() => () => dragCleanupRef.current?.(), []);
  const callbacksRef = useRef({ onMoveNodes, onSelect, selectedIds });
  callbacksRef.current = { onMoveNodes, onSelect, selectedIds };

  /** Type-ahead buffer for the tree (reset after a short pause). */
  const typeaheadRef = useRef<{ buffer: string; at: number }>({ buffer: '', at: 0 });
  const onTreeKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key.length !== 1 || event.key === ' ') return;
    const target = event.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a')) return;
    const now = Date.now();
    const state = typeaheadRef.current;
    const buffer = `${now - state.at < 700 ? state.buffer : ''}${event.key.toLowerCase()}`;
    typeaheadRef.current = { buffer, at: now };
    // Repeating one letter cycles through items starting with it.
    const needle = /^(.)\1+$/.test(buffer) ? buffer[0] : buffer;
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="treeitem"]')];
    const currentIndex = rows.indexOf(target.closest('[role="treeitem"]') as HTMLElement);
    const order = [...rows.slice(currentIndex + 1), ...rows.slice(0, currentIndex + 1)];
    const match = order.find((row) =>
      (row.querySelector('.tree-label')?.textContent ?? '').toLowerCase().startsWith(needle),
    );
    if (match) {
      event.preventDefault();
      match.focus();
    }
  };

  const visibleOrder = useMemo(() => visibleHierarchyIds(root, query), [root, query]);
  const visibleIds = useMemo(() => new Set(visibleOrder), [visibleOrder]);
  // Roving tabindex: the last focused row stays tabbable; otherwise the first.
  const tabbableId = focusId && visibleIds.has(focusId) ? focusId : (visibleOrder[0] ?? null);
  const isVisible = (node: SceneNode) => visibleIds.has(node.id);
  const canCopy = selectedIds.some((id) => id !== root.id);

  // Scroll the selection into view when it changes (Req 33).
  useEffect(() => {
    const id = selectedIds[selectedIds.length - 1];
    if (!id) return;
    const el = document.querySelector(`[data-tree-id="${escapeAttrValue(id)}"]`);
    if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
      (el as HTMLElement).scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIds]);

  const handleRowPointerDown = (node: SceneNode, event: ReactPointerEvent) => {
    if (!onMoveNodes) return;
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a')) return;
    const { selectedIds: current } = callbacksRef.current;
    const ids = current.includes(node.id) ? current : [node.id];
    if (!current.includes(node.id)) onSelect(node.id, { toggle: false, range: false });
    dragRef.current = { ids, startX: event.clientX, startY: event.clientY, active: false };

    const onMove = (moveEvent: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      if (!drag.active) {
        if (Math.hypot(moveEvent.clientX - drag.startX, moveEvent.clientY - drag.startY) < 4) return;
        drag.active = true;
      }
      const at = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
      const rowEl = at?.closest?.('[data-tree-id]') as HTMLElement | null;
      if (!rowEl) {
        setDropTarget(null);
        return;
      }
      const rect = rowEl.getBoundingClientRect();
      setDropTarget({ id: rowEl.dataset.treeId as string, zone: zoneFromPointer(moveEvent.clientY, rect) });
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('keydown', onKey, true);
      dragRef.current = null;
      dragCleanupRef.current = null;
      setDropTarget(null);
    };
    dragCleanupRef.current = cleanup;
    const onUp = (upEvent: PointerEvent) => {
      const drag = dragRef.current;
      const wasActive = drag?.active;
      const idsToMove = drag?.ids ?? [];
      cleanup();
      if (!wasActive) return;
      const at = document.elementFromPoint(upEvent.clientX, upEvent.clientY);
      const rowEl = at?.closest?.('[data-tree-id]') as HTMLElement | null;
      if (!rowEl?.dataset.treeId) return;
      const rect = rowEl.getBoundingClientRect();
      callbacksRef.current.onMoveNodes?.(
        idsToMove,
        rowEl.dataset.treeId,
        zoneFromPointer(upEvent.clientY, rect),
      );
    };
    const onKey = (keyEvent: globalThis.KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault();
        cleanup();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('keydown', onKey, true);
  };

  return (
    <section className="panel-section hierarchy">
      <div className="hierarchy-header">
        <h2 className="panel-title">Hierarchy</h2>
        <div className="hierarchy-actions">
          {headerMenus}
          {onExpandAll && (
            <>
              <button type="button" className="button ghost hierarchy-action" onClick={() => onExpandAll(false)}>
                Expand all
              </button>
              <button type="button" className="button ghost hierarchy-action" onClick={() => onExpandAll(true)}>
                Collapse all
              </button>
            </>
          )}
          {(onCopy || onPaste) && (
            <>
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
            </>
          )}
        </div>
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
      <ul className="tree" role="tree" aria-label="Hierarchy" onKeyDown={onTreeKeyDown}>
        {isVisible(root) && (
          <TreeRow
            node={root}
            depth={0}
            selectedIds={selectedIds}
            searching={searching}
            isVisible={isVisible}
            onSelect={onSelect}
            onToggleCollapsed={onToggleCollapsed}
            onMoveOp={onMoveOp}
            violations={violations}
            onToggleHidden={onToggleHidden}
            breakpointHiddenIds={breakpointHiddenIds}
            clickThroughIds={clickThroughIds}
            onNodeContextMenu={onNodeContextMenu}
            dropTarget={externalDropTarget ?? dropTarget}
            onRowPointerDown={handleRowPointerDown}
            tabbableId={tabbableId}
            onFocusRow={setFocusId}
          />
        )}
      </ul>
      {searching && !isVisible(root) && <p className="hierarchy-no-results">No matching nodes.</p>}
    </section>
  );
}
