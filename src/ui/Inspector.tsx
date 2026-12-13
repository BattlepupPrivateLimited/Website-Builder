import { isInspectorProperty } from '../core/properties';
import { resolveNodeDef } from '../core/registry';
import type { PropertyDef, SceneNode } from '../core/types';
import { InspectorField } from './InspectorField';

interface InspectorProps {
  node: SceneNode;
  canDelete: boolean;
  /** e.g. "Base props" while override editing is not wired up yet (#14). */
  editingScope?: string;
  onChange: (property: string, value: unknown) => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}

const GROUP_ORDER = [
  'Content',
  'Layout',
  'Size',
  'Spacing',
  'Appearance',
  'Typography',
  'General',
  'Advanced',
];

function groupProperties(properties: PropertyDef[]): [string, PropertyDef[]][] {
  const groups = new Map<string, PropertyDef[]>();
  for (const property of properties) {
    const group = property.group ?? 'General';
    const list = groups.get(group) ?? [];
    list.push(property);
    groups.set(group, list);
  }
  return [...groups.entries()].sort(
    ([a], [b]) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b),
  );
}

export function Inspector({ node, canDelete, editingScope, onChange, onRename, onDelete }: InspectorProps) {
  const def = resolveNodeDef(node.type);
  const properties = def.properties.filter(isInspectorProperty);
  const groups = groupProperties(properties);

  return (
    <div className="inspector">
      <div className="inspector-header">
        <input
          className="node-name-input"
          value={node.name}
          onChange={(event) => onRename(event.target.value)}
          aria-label="Node name"
        />
        <div className="node-meta">
          <span>{def.category}</span>
          <span className="node-meta-sep">/</span>
          <span>{def.label}</span>
          {editingScope && (
            <>
              <span className="node-meta-sep">/</span>
              <span>{editingScope}</span>
            </>
          )}
        </div>
        {canDelete && (
          <button className="button danger" onClick={onDelete}>
            Delete node
          </button>
        )}
      </div>

      {groups.length === 0 && (
        <p className="inspector-empty">This node has no editable properties.</p>
      )}

      {groups.map(([group, groupProps]) => (
        <section key={group} className="inspector-group">
          <h3 className="inspector-group-title">
            <span>{group}</span>
            {group === 'Advanced' && <span className="badge">Advanced</span>}
          </h3>
          {groupProps.map((property) => (
            <InspectorField
              key={property.name}
              property={property}
              value={node.props[property.name]}
              onChange={(value) => onChange(property.name, value)}
            />
          ))}
        </section>
      ))}
    </div>
  );
}
