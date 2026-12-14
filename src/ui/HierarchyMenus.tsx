import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { ComponentDef } from '../core/types';
import type { PresetKind } from '../elements/presets';
import { ElementPalette } from './ElementPalette';

interface HierarchyMenusProps {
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
}

/**
 * Header menus for the hierarchy: + inserts elements/presets/components, the
 * kebab holds tree-wide and component actions. Components come straight from
 * the live project list, so newly created ones are indexed immediately.
 */
export function HierarchyMenus({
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
}: HierarchyMenusProps) {
  const [open, setOpen] = useState<'add' | 'more' | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null);
    };
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const run = (action: () => void) => {
    action();
    setOpen(null);
  };

  return (
    <div className="hierarchy-menus" ref={wrapRef}>
      <button
        type="button"
        className="hierarchy-menu-button"
        aria-label="Add element or component"
        aria-expanded={open === 'add'}
        onClick={() => setOpen((current) => (current === 'add' ? null : 'add'))}
      >
        <span aria-hidden>+</span>
      </button>
      <button
        type="button"
        className="hierarchy-menu-button"
        aria-label="Hierarchy options"
        aria-expanded={open === 'more'}
        onClick={() => setOpen((current) => (current === 'more' ? null : 'more'))}
      >
        <span aria-hidden>⋯</span>
      </button>

      {open === 'add' && (
        <div className="hierarchy-popover add-popover" role="menu" aria-label="Add to hierarchy">
          <ElementPalette
            onAdd={(type) => run(() => onAddElement(type))}
            onAddPreset={(kind) => run(() => onAddPreset(kind))}
            onDragStart={onDragStartElement}
          />
          <div className="hierarchy-popover-section">
            <h3 className="palette-category">Components</h3>
            {components.length === 0 ? (
              <p className="panel-hint">
                No components yet. Create one from the ⋯ menu.
              </p>
            ) : (
              <ul className="hierarchy-component-list">
                {components.map((def) => (
                  <li key={def.id}>
                    <button
                      type="button"
                      className="hierarchy-component-row"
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
            <button
              type="button"
              className="button ghost"
              onClick={() => run(onManageComponents)}
            >
              Manage components…
            </button>
          </div>
        </div>
      )}

      {open === 'more' && (
        <div className="hierarchy-popover more-popover" role="menu" aria-label="Hierarchy options">
          <button type="button" role="menuitem" onClick={() => run(() => onExpandAll(false))}>
            Expand all
          </button>
          <button type="button" role="menuitem" onClick={() => run(() => onExpandAll(true))}>
            Collapse all
          </button>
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
        </div>
      )}
    </div>
  );
}
