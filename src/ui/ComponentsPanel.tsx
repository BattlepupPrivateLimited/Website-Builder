import { useState } from 'react';
import { collectSlotNames } from '../core/components';
import { isInspectorProperty } from '../core/properties';
import { resolveNodeDef } from '../core/registry';
import type { ComponentDef, SceneNode } from '../core/types';

interface ComponentsPanelProps {
  components: readonly ComponentDef[];
  /** Cross-page instance counts per definition id (delete gate, Q11). */
  instanceCounts: ReadonlyMap<string, number>;
  /** Currently selected plain node eligible for capture, if any. */
  capturableNode: SceneNode | null;
  editingComponentId: string | null;
  onCreateFromNode: (name: string, exposedProps: string[]) => void;
  onNewBlank: (name: string) => void;
  onInsert: (componentId: string) => void;
  onOpen: (componentId: string) => void;
  onRename: (componentId: string, name: string) => void;
  onToggleExposed: (componentId: string, property: string, exposed: boolean) => void;
  onDelete: (componentId: string) => void;
}

function duplicateSlotNames(def: ComponentDef): string[] {
  const counts = new Map<string, number>();
  for (const name of collectSlotNames(def.root)) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts.entries()].filter(([, count]) => count > 1).map(([name]) => name);
}

/**
 * Component library (SPEC-0002): create from the selected node (replaced by
 * a linked instance, Q4), create blank subscenes, insert linked instances
 * on any page, and manage definition metadata. Tree editing lives in the
 * subscene view (Q16/Q19); this panel owns rename/exposed/delete.
 */
export function ComponentsPanel({
  components,
  instanceCounts,
  capturableNode,
  editingComponentId,
  onCreateFromNode,
  onNewBlank,
  onInsert,
  onOpen,
  onRename,
  onToggleExposed,
  onDelete,
}: ComponentsPanelProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState('');
  const [exposed, setExposed] = useState<Set<string>>(new Set());
  const [blankName, setBlankName] = useState('');

  const rootProps = capturableNode
    ? resolveNodeDef(capturableNode.type).properties.filter(isInspectorProperty)
    : [];

  const openCreate = () => {
    setCreateName(capturableNode?.name ?? '');
    setExposed(new Set());
    setShowCreate(true);
  };

  return (
    <section className="panel-section components-panel" aria-label="Components">
      <h2 className="panel-title">Components</h2>

      <button
        type="button"
        className="button ghost component-action"
        disabled={!capturableNode}
        onClick={openCreate}
        title={capturableNode ? 'Turn the selected node into a reusable component' : 'Select a node on the canvas first'}
      >
        Create component from selection
      </button>
      {showCreate && capturableNode && (
        <form
          className="component-create-form"
          onSubmit={(event) => {
            event.preventDefault();
            onCreateFromNode(createName.trim() || capturableNode.name, [...exposed]);
            setShowCreate(false);
          }}
        >
          <label className="token-form-label" htmlFor="component-name">Component name</label>
          <input
            id="component-name"
            type="text"
            value={createName}
            onChange={(event) => setCreateName(event.target.value)}
          />
          <p className="panel-hint">
            Exposed properties can be overridden per instance. Slots are declared automatically from any
            Slot placeholders inside the selection.
          </p>
          {rootProps.length === 0 && <p className="panel-hint">This node has no editable properties to expose.</p>}
          {rootProps.map((property) => (
            <label key={property.name} className="component-expose-option">
              <input
                type="checkbox"
                checked={exposed.has(property.name)}
                onChange={(event) => {
                  setExposed((current) => {
                    const next = new Set(current);
                    if (event.target.checked) next.add(property.name);
                    else next.delete(property.name);
                    return next;
                  });
                }}
              />
              {property.label}
            </label>
          ))}
          <div className="component-form-actions">
            <button type="submit" className="button primary">Create component</button>
            <button type="button" className="button ghost" onClick={() => setShowCreate(false)}>Cancel</button>
          </div>
        </form>
      )}

      <form
        className="component-blank-form"
        onSubmit={(event) => {
          event.preventDefault();
          onNewBlank(blankName.trim() || 'Component');
          setBlankName('');
        }}
      >
        <label className="token-form-label" htmlFor="blank-component-name">New blank component</label>
        <input
          id="blank-component-name"
          type="text"
          value={blankName}
          onChange={(event) => setBlankName(event.target.value)}
          placeholder="Card"
        />
        <button type="submit" className="button ghost component-action">Create blank &amp; open subscene</button>
      </form>

      {components.length === 0 ? (
        <p className="panel-hint">
          No components yet. Select a node and create one, or start blank — instances stay linked, so editing
          the definition updates every copy.
        </p>
      ) : (
        <ul className="component-list">
          {components.map((def) => {
            const count = instanceCounts.get(def.id) ?? 0;
            const duplicates = duplicateSlotNames(def);
            const rootDef = resolveNodeDef(def.root.type);
            const rootPropsOfDef = rootDef.properties.filter(isInspectorProperty);
            return (
              <li key={def.id} className="component-item">
                <label className="sr-only" htmlFor={`component-rename-${def.id}`}>Name for component {def.name}</label>
                <input
                  id={`component-rename-${def.id}`}
                  className="component-name-input"
                  type="text"
                  value={def.name}
                  onChange={(event) => onRename(def.id, event.target.value)}
                />
                <p className="component-meta">
                  {count} {count === 1 ? 'instance' : 'instances'}
                  {def.slots.length > 0 && ` · ${def.slots.length} ${def.slots.length === 1 ? 'slot' : 'slots'}`}
                  {editingComponentId === def.id && ' · subscene open'}
                </p>
                {duplicates.length > 0 && (
                  <p className="field-error" role="alert">
                    Duplicate slot placeholder{duplicates.length > 1 ? 's' : ''}: {duplicates.join(', ')}
                  </p>
                )}
                <div className="component-item-actions">
                  <button type="button" className="button ghost component-action" onClick={() => onInsert(def.id)}>
                    Insert
                  </button>
                  <button type="button" className="button ghost component-action" onClick={() => onOpen(def.id)}>
                    Open subscene
                  </button>
                  <button
                    type="button"
                    className="button ghost component-action"
                    disabled={count > 0}
                    title={count > 0 ? `Detach or delete the ${count} instance${count === 1 ? '' : 's'} first` : 'Delete this component definition'}
                    onClick={() => onDelete(def.id)}
                  >
                    Delete
                  </button>
                </div>
                {count > 0 && (
                  <p className="panel-hint">Delete is blocked while instances exist — detach or delete them first.</p>
                )}
                <details className="component-exposed">
                  <summary>Exposed properties ({def.exposedProps.length})</summary>
                  {rootPropsOfDef.length === 0 && <p className="panel-hint">Root node has no editable properties.</p>}
                  {rootPropsOfDef.map((property) => (
                    <label key={property.name} className="component-expose-option">
                      <input
                        type="checkbox"
                        checked={def.exposedProps.includes(property.name)}
                        onChange={(event) => onToggleExposed(def.id, property.name, event.target.checked)}
                      />
                      {property.label}
                    </label>
                  ))}
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
