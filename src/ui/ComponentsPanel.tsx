import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import { collectSlotNames, exposedPathKey } from '../core/components';
import { isInspectorProperty } from '../core/properties';
import { resolveNodeDef } from '../core/registry';
import type { ComponentDef, SceneNode } from '../core/types';
import { CollapsibleSection } from './CollapsibleSection';
import { InlineConfirm } from './InlineConfirm';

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
  /** Drag an instance onto the canvas (post-M6); plain click still inserts. */
  onDragStartComponent?: (componentId: string, event: ReactPointerEvent) => void;
  onOpen: (componentId: string) => void;
  onRename: (componentId: string, name: string) => void;
  onToggleExposed: (componentId: string, property: string, exposed: boolean) => void;
  onDelete: (componentId: string) => void;
}

/** Scoped exposed entries for pseudo/state/actions on a root node (M6 #42). */
function scopedExposedEntries(root: SceneNode): { name: string; label: string }[] {
  const entries: { name: string; label: string }[] = [];
  if (root.actions && root.actions.length > 0) {
    entries.push({ name: 'actions', label: 'Actions (whole list)' });
  }
  for (const [state, bucket] of Object.entries(root.stateProps ?? {})) {
    for (const property of Object.keys(bucket ?? {})) {
      const propDef = resolveNodeDef(root.type).properties.find((p) => p.name === property);
      entries.push({
        name: `state:${state}:${property}`,
        label: `State ${state}: ${propDef?.label ?? property}`,
      });
    }
  }
  for (const child of root.children) {
    if (child.type !== 'pseudo-before' && child.type !== 'pseudo-after') continue;
    const kind = child.type === 'pseudo-before' ? 'before' : 'after';
    for (const property of ['content', 'display', 'width', 'height', 'background-color', 'border-radius']) {
      if (property in child.props) {
        const propDef = resolveNodeDef(child.type).properties.find((p) => p.name === property);
        entries.push({
          name: `pseudo:${kind}:${property}`,
          label: `::${kind} ${propDef?.label ?? property}`,
        });
      }
    }
  }
  return entries;
}

/**
 * Nested expose candidates (SPEC-0006 R21): every inspector property of every
 * descendant, keyed by its stable id path. Pseudo nodes are skipped - the
 * root scoped entries already cover the definition root's pseudo/state.
 */
function nestedExposedEntries(def: ComponentDef): { key: string; label: string }[] {
  const entries: { key: string; label: string }[] = [];
  const walk = (node: SceneNode, nodeIds: string[]): void => {
    for (const child of node.children) {
      if (child.type === 'pseudo-before' || child.type === 'pseudo-after') continue;
      const ids = [...nodeIds, child.id];
      for (const property of resolveNodeDef(child.type).properties.filter(isInspectorProperty)) {
        entries.push({
          key: exposedPathKey(ids, property.name),
          label: `${child.name} › ${property.label}`,
        });
      }
      walk(child, ids);
    }
  };
  walk(def.root, []);
  return entries;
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
  onDragStartComponent,
  onOpen,
  onRename,
  onToggleExposed,
  onDelete,
}: ComponentsPanelProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState('');
  const [exposed, setExposed] = useState<Set<string>>(new Set());
  const [blankName, setBlankName] = useState('');
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);

  const rootProps = capturableNode
    ? resolveNodeDef(capturableNode.type).properties.filter(isInspectorProperty)
    : [];

  const openCreate = () => {
    setCreateName(capturableNode?.name ?? '');
    setExposed(new Set());
    setShowCreate(true);
  };

  return (
    <CollapsibleSection id="components" title="Components" className="components-panel" ariaLabel="Components">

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
          {scopedExposedEntries(capturableNode).map((entry) => (
            <label key={entry.name} className="component-expose-option">
              <input
                type="checkbox"
                checked={exposed.has(entry.name)}
                onChange={(event) => {
                  setExposed((current) => {
                    const next = new Set(current);
                    if (event.target.checked) next.add(entry.name);
                    else next.delete(entry.name);
                    return next;
                  });
                }}
              />
              {entry.label}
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
            const nestedExposed = nestedExposedEntries(def);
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
                  <button
                    type="button"
                    className="button ghost component-action"
                    draggable={false}
                    onDragStart={(event) => event.preventDefault()}
                    onClick={() => onInsert(def.id)}
                    onPointerDown={(event: ReactPointerEvent) => onDragStartComponent?.(def.id, event)}
                    title="Insert, or drag onto the canvas"
                  >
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
                    onClick={() => setConfirmingDeleteId(def.id)}
                  >
                    Delete
                  </button>
                </div>
                {confirmingDeleteId === def.id && (
                  <InlineConfirm
                    message={`Delete component “${def.name}”? Its subscene and any overrides go with it.`}
                    confirmLabel="Delete component"
                    onConfirm={() => {
                      setConfirmingDeleteId(null);
                      onDelete(def.id);
                    }}
                    onCancel={() => setConfirmingDeleteId(null)}
                  />
                )}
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
                  {scopedExposedEntries(def.root).map((entry) => (
                    <label key={entry.name} className="component-expose-option">
                      <input
                        type="checkbox"
                        checked={def.exposedProps.includes(entry.name)}
                        onChange={(event) => onToggleExposed(def.id, entry.name, event.target.checked)}
                      />
                      {entry.label}
                    </label>
                  ))}
                  {nestedExposed.length > 0 && (
                    <details className="component-exposed">
                      <summary>Nested properties ({nestedExposed.length})</summary>
                      <p className="panel-hint">
                        Exposed by id path (<code>root.node.property</code>). Paths survive renames; reparenting
                        a node changes its path, and a stale override is ignored with the value kept.
                      </p>
                      {nestedExposed.map((entry) => (
                        <label key={entry.key} className="component-expose-option">
                          <input
                            type="checkbox"
                            checked={def.exposedProps.includes(entry.key)}
                            onChange={(event) => onToggleExposed(def.id, entry.key, event.target.checked)}
                          />
                          {entry.label}
                        </label>
                      ))}
                    </details>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </CollapsibleSection>
  );
}
