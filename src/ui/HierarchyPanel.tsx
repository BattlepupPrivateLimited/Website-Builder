import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { canBeChildOf } from '../core/constraints';
import type { DropZone } from '../core/document';
import { allNodeDefs, resolveNodeDef } from '../core/registry';
import { isPseudoType, type SceneNode } from '../core/types';
import { categoryGlyph } from './ElementPalette';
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
  /** ↑/↓/indent/outdent buttons + Alt+Arrow (M6 #39). */
  onMoveOp?: (id: string, op: MoveOp) => void;
  /** Row "+": add a child via constraints-filtered picker (M6 #39). */
  onAddChild?: (parentId: string, type: string) => void;
  onDuplicate?: (id: string) => void;
  onDeleteNode?: (id: string) => void;
  /** Expand/collapse all (M6 #39). */
  onExpandAll?: (collapsed: boolean) => void;
  /** Grandfathered constraint warnings by node id (M6 #38). */
  violations?: ReadonlyMap<string, string>;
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
  onAddChild?: HierarchyPanelProps['onAddChild'];
  onDuplicate?: HierarchyPanelProps['onDuplicate'];
  onDeleteNode?: HierarchyPanelProps['onDeleteNode'];
  violations?: ReadonlyMap<string, string>;
  dropTarget?: { id: string; zone: DropZone } | null;
  onRowPointerDown?: (node: SceneNode, event: ReactPointerEvent) => void;
  addChildOpenId: string | null;
  onToggleAddChild: (id: string | null) => void;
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
  onAddChild,
  onDuplicate,
  onDeleteNode,
  violations,
  dropTarget,
  onRowPointerDown,
  addChildOpenId,
  onToggleAddChild,
}: TreeRowProps) {
  const def = resolveNodeDef(node.type);
  const allChildren = hierarchyChildren(node);
  const visibleChildren = searching ? allChildren.filter(isVisible) : allChildren;
  const hasChildren = allChildren.length > 0;
  const collapsed = !searching && Boolean(node.editor?.collapsed);
  const isSelected = selectedIds.includes(node.id);
  const warning = violations?.get(node.id);
  const dropZone = dropTarget?.id === node.id ? dropTarget.zone : null;
  const pickerOpen = addChildOpenId === node.id;
  const [pickerType, setPickerType] = useState('stack');

  const childTypeOptions = useMemo(
    () =>
      allNodeDefs().filter(
        (candidate) =>
          candidate.type !== 'page' &&
          candidate.type !== 'component' &&
          !isPseudoType(candidate.type) &&
          canBeChildOf(node, candidate.type),
      ),
    [node],
  );
  const effectivePickerType = childTypeOptions.some((d) => d.type === pickerType)
    ? pickerType
    : childTypeOptions[0]?.type ?? '';

  const handleClick = (event: MouseEvent) => {
    onSelect(node.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
  };
  const handleKeyDown = (event: KeyboardEvent) => {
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

  const rowAction = (label: string, title: string, op: () => void) => (
    <button
      type="button"
      className="tree-row-action"
      aria-label={title}
      title={title}
      onClick={(event) => {
        event.stopPropagation();
        op();
      }}
    >
      {label}
    </button>
  );

  return (
    <li
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasChildren ? !collapsed : undefined}
      tabIndex={0}
      data-tree-id={node.id}
      onKeyDown={handleKeyDown}
    >
      <div
        className={`tree-row${isSelected ? ' is-selected' : ''}${dropZone ? ` is-drop-${dropZone}` : ''}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={handleClick}
        onPointerDown={(event) => onRowPointerDown?.(node, event)}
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
        {warning && (
          <span className="tree-warning" title={warning} aria-label={`Nesting warning: ${warning}`}>
            ⚠
          </span>
        )}
        <span className="tree-type">{def.label}</span>
        {(onMoveOp || onAddChild || onDuplicate || onDeleteNode) && (
          <span className="tree-row-actions">
            {onMoveOp && rowAction('↑', `Move ${node.name} up`, () => onMoveOp(node.id, 'up'))}
            {onMoveOp && rowAction('↓', `Move ${node.name} down`, () => onMoveOp(node.id, 'down'))}
            {onMoveOp && rowAction('⇤', `Outdent ${node.name}`, () => onMoveOp(node.id, 'outdent'))}
            {onMoveOp && rowAction('⇥', `Indent ${node.name}`, () => onMoveOp(node.id, 'indent'))}
            {onAddChild &&
              !isPseudoType(node.type) &&
              rowAction('+', `Add child to ${node.name}`, () =>
                onToggleAddChild(pickerOpen ? null : node.id),
              )}
            {onDuplicate && rowAction('⧉', `Duplicate ${node.name}`, () => onDuplicate(node.id))}
            {onDeleteNode && rowAction('×', `Delete ${node.name}`, () => onDeleteNode(node.id))}
          </span>
        )}
      </div>
      {pickerOpen && onAddChild && (
        <div className="tree-add-picker" style={{ paddingLeft: 22 + depth * 14 }}>
          <label>
            Add to {node.name}
            <select
              aria-label={`Child element for ${node.name}`}
              value={effectivePickerType}
              onChange={(event) => setPickerType(event.target.value)}
            >
              {childTypeOptions.map((candidate) => (
                <option key={candidate.type} value={candidate.type}>
                  {candidate.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button ghost"
            disabled={!effectivePickerType}
            onClick={() => {
              if (effectivePickerType) onAddChild(node.id, effectivePickerType);
              onToggleAddChild(null);
            }}
          >
            Add element
          </button>
        </div>
      )}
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
              onAddChild={onAddChild}
              onDuplicate={onDuplicate}
              onDeleteNode={onDeleteNode}
              violations={violations}
              dropTarget={dropTarget}
              onRowPointerDown={onRowPointerDown}
              addChildOpenId={addChildOpenId}
              onToggleAddChild={onToggleAddChild}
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
  onAddChild,
  onDuplicate,
  onDeleteNode,
  onExpandAll,
  violations,
}: HierarchyPanelProps) {
  const [internalQuery, setInternalQuery] = useState('');
  const query = controlledQuery ?? internalQuery;
  const setQuery = onQueryChange ?? setInternalQuery;
  const searching = query.trim() !== '';
  const [dropTarget, setDropTarget] = useState<{ id: string; zone: DropZone } | null>(null);
  const [addChildOpenId, setAddChildOpenId] = useState<string | null>(null);
  const dragRef = useRef<{ ids: string[]; startX: number; startY: number; active: boolean } | null>(null);
  const callbacksRef = useRef({ onMoveNodes, onSelect, selectedIds });
  callbacksRef.current = { onMoveNodes, onSelect, selectedIds };

  const visibleIds = useMemo(() => new Set(visibleHierarchyIds(root, query)), [root, query]);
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
      window.removeEventListener('keydown', onKey, true);
      dragRef.current = null;
      setDropTarget(null);
    };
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
    window.addEventListener('keydown', onKey, true);
  };

  return (
    <section className="panel-section hierarchy">
      <div className="hierarchy-header">
        <h2 className="panel-title">Hierarchy</h2>
        <div className="hierarchy-actions">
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
            onMoveOp={onMoveOp}
            onAddChild={onAddChild}
            onDuplicate={onDuplicate}
            onDeleteNode={onDeleteNode}
            violations={violations}
            dropTarget={dropTarget}
            onRowPointerDown={handleRowPointerDown}
            addChildOpenId={addChildOpenId}
            onToggleAddChild={setAddChildOpenId}
          />
        )}
      </ul>
      {searching && !isVisible(root) && <p className="hierarchy-no-results">No matching nodes.</p>}
    </section>
  );
}
