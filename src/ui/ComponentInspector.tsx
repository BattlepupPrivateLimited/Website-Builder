import { decodeScopedOverrideKey, parseExposedPath, resolveExposedNode } from '../core/components';
import { resolveNodeDef } from '../core/registry';
import type { ComponentDef, PropertyDef, PropertyValue, SceneNode, TokenGroup } from '../core/types';
import { InspectorField } from './InspectorField';

interface ComponentInspectorProps {
  node: SceneNode;
  /** The instance's definition; undefined renders the missing state. */
  def: ComponentDef | undefined;
  tokenGroups?: readonly TokenGroup[];
  onRename: (name: string) => void;
  onDelete: () => void;
  onDetach: () => void;
  /** Write one exposed-property override on the instance. */
  onOverride: (property: string, value: unknown) => void;
  onSlotAdd: (slotName: string, type: string) => void;
  onSlotRemove: (slotName: string, childId: string) => void;
  onSlotClear: (slotName: string) => void;
  onSelectNode: (id: string) => void;
  /** Toggle editor visibility for the instance (same as the hierarchy eye). */
  onToggleHidden?: () => void;
  /** Toggle "allow added children" on the instance (SPEC-0006 R21). */
  onToggleAllowChildren?: (allow: boolean) => void;
}

const SLOT_ADD_TYPES: { type: string; label: string }[] = [
  { type: 'heading', label: 'Heading' },
  { type: 'paragraph', label: 'Paragraph' },
  { type: 'stack', label: 'Stack' },
];

/**
 * Inspector for a component instance (SPEC-0002 Q9/Q10): exposed root
 * properties become fields whose edits write instance overrides, and each
 * declared slot gets content controls. Definition-internal nodes are not
 * edited here — detach to plain nodes, or open the subscene.
 */
export function ComponentInspector({
  node,
  def,
  tokenGroups,
  onRename,
  onDelete,
  onDetach,
  onOverride,
  onSlotAdd,
  onSlotRemove,
  onSlotClear,
  onSelectNode,
  onToggleHidden,
  onToggleAllowChildren,
}: ComponentInspectorProps) {
  const instance = node.component;
  return (
    <div className="inspector component-inspector">
      <div className="inspector-header">
        <input
          className="node-name-input"
          value={node.name}
          onChange={(event) => onRename(event.target.value)}
          aria-label="Instance name"
        />
        <div className="node-meta">
          <span>Components</span>
          <span className="node-meta-sep">/</span>
          <span>{def?.name ?? instance?.componentId ?? 'missing'}</span>
          <span className="node-meta-sep">/</span>
          <span>Instance</span>
        </div>
        {onToggleHidden && (
          <div className="node-header-actions">
            <button
              type="button"
              className="button ghost node-visibility-toggle"
              aria-pressed={!node.editor?.hidden}
              aria-label={node.editor?.hidden ? 'Show instance in editor' : 'Hide instance in editor (still exports)'}
              title={node.editor?.hidden ? 'Show in editor' : 'Hide in editor (still exports)'}
              onClick={onToggleHidden}
            >
              <span aria-hidden>{node.editor?.hidden ? '◌' : '◉'}</span>{' '}
              {node.editor?.hidden ? 'Show' : 'Hide'}
            </button>
          </div>
        )}
      </div>

      {!def || !instance ? (
        <div className="inspector-group">
          <p className="field-error" role="alert">
            This instance's component definition ({instance?.componentId ?? 'unknown'}) is missing from the
            project. Detach it to keep the rendered content as plain nodes, or delete it.
          </p>
          <button type="button" className="button ghost" onClick={onDetach} disabled={!def}>
            Detach to plain nodes
          </button>
        </div>
      ) : (
        <>
          <section className="inspector-group" aria-label="Exposed properties">
            <h3 className="inspector-group-title">Exposed properties</h3>
            {def.exposedProps.length === 0 && (
              <p className="panel-hint">No properties are exposed. Open the subscene panel to expose root properties.</p>
            )}
            {def.exposedProps.map((propertyName) => {
              if (propertyName === 'actions') {
                const count = instance.actionOverrides?.length ?? def.root.actions?.length ?? 0;
                return (
                  <p key={propertyName} className="panel-hint">
                    Actions ({count}) — edit the list in the subscene; per-instance
                    overrides apply when expanded.
                  </p>
                );
              }
              const rootDef = resolveNodeDef(def.root.type);
              const scoped = decodeScopedOverrideKey(propertyName);
              let property: PropertyDef;
              let scopedValue: PropertyValue | undefined;
              if (scoped?.scope === 'state' && scoped.state) {
                property = rootDef.properties.find((p) => p.name === scoped.property) ?? {
                  name: scoped.property,
                  label: scoped.property,
                  type: 'string',
                  default: '',
                };
                scopedValue = def.root.stateProps?.[scoped.state as 'hover' | 'focus' | 'active']?.[scoped.property];
              } else if (scoped?.scope === 'pseudo' && scoped.pseudo) {
                const pseudoType = scoped.pseudo === 'before' ? 'pseudo-before' : 'pseudo-after';
                const pseudoDef = resolveNodeDef(pseudoType);
                property = pseudoDef.properties.find((p) => p.name === scoped.property) ?? {
                  name: scoped.property,
                  label: scoped.property,
                  type: 'string',
                  default: '',
                };
                const pseudoChild = def.root.children.find((child) => child.type === pseudoType);
                scopedValue = pseudoChild?.props[scoped.property];
              } else {
                // Deep path (SPEC-0006 R21): resolve the target node by id path
                // and edit the named property on it. A stale path falls back to
                // a plain text field so the override is still visible/clearable.
                const deep = parseExposedPath(propertyName);
                const target = deep ? resolveExposedNode(def.root, deep.nodeIds) : def.root;
                const targetDef = resolveNodeDef(target?.type ?? def.root.type);
                const propName = deep ? deep.property : propertyName;
                property = targetDef.properties.find((p) => p.name === propName) ?? {
                  name: propName,
                  label: propName,
                  type: 'string',
                  default: '',
                };
                scopedValue = target?.props[propName];
              }
              // Scoped keys keep their full key as the override name, but the
              // field edits the underlying property definition.
              const fieldProperty: PropertyDef = scoped
                ? { ...property, name: propertyName, label: `${property.label} (${propertyName})` }
                : property;
              const value: PropertyValue = (instance.overrides?.[propertyName] ??
                scopedValue ??
                property.default) as PropertyValue;
              const overridden = instance.overrides !== undefined && propertyName in instance.overrides;
              return (
                <InspectorField
                  key={propertyName}
                  property={fieldProperty}
                  value={value}
                  tokenGroups={tokenGroups}
                  badgeText={overridden ? 'Overridden on this instance' : undefined}
                  badgeTone="accent"
                  onChange={(next) => onOverride(propertyName, next)}
                />
              );
            })}
          </section>

          {onToggleAllowChildren && (
            <section className="inspector-group" aria-label="Added children">
              <label className="component-expose-option">
                <input
                  type="checkbox"
                  checked={instance.allowChildren === true}
                  onChange={(event) => onToggleAllowChildren(event.target.checked)}
                />
                Allow added children
              </label>
              <p className="panel-hint">
                Extra children you add to this instance render after the definition tree. Slots stay the
                recommended way to supply structured content.
              </p>
            </section>
          )}

          {def.slots.map((slot) => {
            const supplied = instance.slots?.[slot.name];
            return (
              <section key={slot.name} className="inspector-group" aria-label={`Slot ${slot.label}`}>
                <h3 className="inspector-group-title">Slot: {slot.label}</h3>
                {supplied === undefined ? (
                  <p className="panel-hint">Using the definition's default content.</p>
                ) : supplied.length === 0 ? (
                  <p className="panel-hint">Slot cleared — renders nothing.</p>
                ) : (
                  <ul className="slot-child-list">
                    {supplied.map((child) => (
                      <li key={child.id} className="slot-child-row">
                        <button
                          type="button"
                          className="slot-child-select"
                          onClick={() => onSelectNode(child.id)}
                        >
                          {child.name}
                        </button>
                        <button
                          type="button"
                          className="slot-child-remove"
                          aria-label={`Remove ${child.name} from slot ${slot.label}`}
                          onClick={() => onSlotRemove(slot.name, child.id)}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="slot-add-actions">
                  {SLOT_ADD_TYPES.map((entry) => (
                    <button
                      key={entry.type}
                      type="button"
                      className="button ghost slot-add-button"
                      aria-label={`Add ${entry.label.toLowerCase()} to slot ${slot.label}`}
                      onClick={() => onSlotAdd(slot.name, entry.type)}
                    >
                      + {entry.label}
                    </button>
                  ))}
                  {supplied !== undefined && (
                    <button
                      type="button"
                      className="button ghost slot-add-button"
                      onClick={() => onSlotClear(slot.name)}
                    >
                      Clear slot (use default)
                    </button>
                  )}
                </div>
              </section>
            );
          })}

          <div className="inspector-group component-inspector-actions">
            <button type="button" className="button ghost" onClick={onDetach}>
              Detach to plain nodes
            </button>
            <p className="panel-hint">
              Detaching expands this instance into editable plain nodes and unlinks it from “{def.name}”.
            </p>
          </div>
        </>
      )}

      <div className="inspector-header component-inspector-delete">
        <button type="button" className="button danger" onClick={onDelete}>
          Delete instance
        </button>
      </div>
    </div>
  );
}
