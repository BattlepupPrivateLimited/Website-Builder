import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { ConnectionRow } from '../core/connections';
import type { ComponentDef } from '../core/types';
import type { PresetKind } from '../elements/presets';
import { ConnectionsDialog } from './ConnectionsDialog';
import { ElementPalette } from './ElementPalette';

interface HierarchyMenusProps {
  /** Increment to open the add popover from a keyboard shortcut. */
  openAddSignal?: number;
  components: readonly ComponentDef[];
  instanceCounts: ReadonlyMap<string, number>;
  canCreateFromSelection: boolean;
  onAddElement: (type: string) => void;
  onAddPreset: (kind: PresetKind) => void;
  onDragStartElement?: (type: string, event: ReactPointerEvent) => void;
  onInsertComponent: (componentId: string) => void;
  onExpandAll: (collapsed: boolean) => void;
  onCreateFromSelection: () => void;
  onCreateBlankComponent: () => void;
  onManageComponents: () => void;
  /** Page connections for the Connections dialog (SPEC-0008 G4). */
  connections?: readonly ConnectionRow[];
  onJumpToNode?: (nodeId: string) => void;
  onRemoveAction?: (sourceId: string, actionId: string) => void;
  /** Editor groups present on this page (G5 Select group). */
  groups?: readonly { name: string; count: number }[];
  onSelectGroup?: (name: string) => void;
}

type MenuKind = 'add' | 'more';

interface Anchor {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Header menus for the hierarchy: + inserts elements/presets/components, the
 * kebab holds tree-wide and component actions. Components come straight from
 * the live project list, so newly created ones are indexed immediately.
 *
 * The menus render in a portal anchored to their button (fixed positioning),
 * so the left panel's scroll container can never clip them.
 */
export function HierarchyMenus({
  openAddSignal,
  components,
  instanceCounts,
  canCreateFromSelection,
  onAddElement,
  onAddPreset,
  onDragStartElement,
  onInsertComponent,
  onExpandAll,
  onCreateFromSelection,
  onCreateBlankComponent,
  onManageComponents,
  connections,
  onJumpToNode,
  onRemoveAction,
  groups,
  onSelectGroup,
}: HierarchyMenusProps) {
  const [open, setOpen] = useState<MenuKind | null>(null);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);

  const measure = (kind: MenuKind): Anchor | null => {
    const element = kind === 'add' ? addButtonRef.current : moreButtonRef.current;
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
  };

  const toggle = (kind: MenuKind) => {
    if (open === kind) {
      setOpen(null);
      return;
    }
    setAnchor(measure(kind));
    setOpen(kind);
  };

  useEffect(() => {
    if (!openAddSignal || !addButtonRef.current) return;
    const rect = addButtonRef.current.getBoundingClientRect();
    setAnchor({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
    setOpen('add');
  }, [openAddSignal]);

  useEffect(() => {
    if (!open) return;
    // The add popover focuses its search box itself; the kebab menu hands
    // focus to its first item so arrow/Tab operate inside the portal.
    if (open === 'more') {
      popoverRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    }
    const reposition = () => {
      const next = measure(open);
      setAnchor((prev) =>
        prev && next && prev.left === next.left && prev.top === next.top && prev.right === next.right && prev.bottom === next.bottom
          ? prev
          : next,
      );
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (wrapRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null);
    };
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey);
    // Capture phase catches the left panel's own scroll, not just the window's.
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    return () => {
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
      if (open === 'more') moreButtonRef.current?.focus();
    };
  }, [open]);

  const run = (action: () => void) => {
    action();
    setOpen(null);
  };

  const popover =
    open !== null && anchor
      ? createPortal(
          <div
            ref={popoverRef}
            className={`hierarchy-popover ${open === 'add' ? 'add-popover' : 'more-popover'}`}
            role="menu"
            aria-label={open === 'add' ? 'Add to hierarchy' : 'Hierarchy options'}
            style={
              open === 'add'
                ? {
                    left: anchor.left,
                    top: anchor.bottom + 6,
                    maxHeight: `calc(100vh - ${Math.round(anchor.bottom) + 14}px)`,
                  }
                : { left: Math.max(8, anchor.right - 220), top: anchor.bottom + 6 }
            }
          >
            {open === 'add' ? (
              <>
                <ElementPalette
                  autoFocusSearch
                  onAdd={(type) => run(() => onAddElement(type))}
                  onAddPreset={(kind) => run(() => onAddPreset(kind))}
                  onDragStart={onDragStartElement}
                />
                <div className="hierarchy-popover-section">
                  <h3 className="palette-category">Components</h3>
                  {components.length === 0 ? (
                    <p className="panel-hint">No components yet. Create one from the ⋯ menu.</p>
                  ) : (
                    <ul className="hierarchy-component-list">
                      {components.map((def) => (
                        <li key={def.id}>
                          <button
                            type="button"
                            className="hierarchy-component-row"
                            title={`Insert an instance of ${def.name}`}
                            onClick={() => run(() => onInsertComponent(def.id))}
                          >
                            <span className="hierarchy-component-name">{def.name}</span>
                            <span className="hierarchy-component-count">
                              {instanceCounts.get(def.id) ?? 0}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button type="button" className="button ghost" onClick={() => run(onManageComponents)}>
                    Manage components…
                  </button>
                </div>
              </>
            ) : (
              <>
                <button type="button" role="menuitem" onClick={() => run(() => onExpandAll(false))}>
                  Expand all
                </button>
                <button type="button" role="menuitem" onClick={() => run(() => onExpandAll(true))}>
                  Collapse all
                </button>
                {onSelectGroup && groups && groups.length > 0 && (
                  <>
                    <div className="hierarchy-menu-separator" role="separator" />
                    <span className="palette-category">Select group</span>
                    {groups.map((group) => (
                      <button
                        key={group.name}
                        type="button"
                        role="menuitem"
                        onClick={() => run(() => onSelectGroup(group.name))}
                      >
                        {group.name}{' '}
                        <span className="hierarchy-component-count">{group.count}</span>
                      </button>
                    ))}
                  </>
                )}
                {connections && (
                  <>
                    <div className="hierarchy-menu-separator" role="separator" />
                    <button type="button" role="menuitem" onClick={() => run(() => setConnectionsOpen(true))}>
                      Connections…
                    </button>
                  </>
                )}
                <div className="hierarchy-menu-separator" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canCreateFromSelection}
                  title={
                    canCreateFromSelection
                      ? 'Turn the selected node into a reusable component'
                      : 'Select a single plain node first'
                  }
                  onClick={() => run(onCreateFromSelection)}
                >
                  Create component from selection
                </button>
                <button type="button" role="menuitem" onClick={() => run(onCreateBlankComponent)}>
                  New blank component
                </button>
                <button type="button" role="menuitem" onClick={() => run(onManageComponents)}>
                  Manage components…
                </button>
              </>
            )}
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="hierarchy-menus" ref={wrapRef}>
      <button
        ref={addButtonRef}
        type="button"
        className="hierarchy-menu-button"
        aria-label="Add element or component"
        title="Add element or component"
        aria-expanded={open === 'add'}
        onClick={() => toggle('add')}
      >
        <span aria-hidden>+</span>
      </button>
      <button
        ref={moreButtonRef}
        type="button"
        className="hierarchy-menu-button"
        aria-label="Hierarchy options"
        title="Hierarchy options"
        aria-expanded={open === 'more'}
        onClick={() => toggle('more')}
      >
        <span aria-hidden>⋯</span>
      </button>
      {popover}
      {connectionsOpen && connections && (
        <ConnectionsDialog
          rows={connections}
          onClose={() => setConnectionsOpen(false)}
          onJump={(nodeId) => {
            setConnectionsOpen(false);
            onJumpToNode?.(nodeId);
          }}
          onRemove={(sourceId, actionId) => onRemoveAction?.(sourceId, actionId)}
        />
      )}
    </div>
  );
}
