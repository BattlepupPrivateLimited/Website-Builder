import { useMemo, useState } from 'react';
import {
  overrideCounts,
  resolveEffectiveProps,
  resolveProperty,
} from '../core/breakpoints';
import { isInspectorProperty } from '../core/properties';
import { resolveNodeDef } from '../core/registry';
import type { Breakpoint, PropertyDef, SceneNode } from '../core/types';
import { InspectorField } from './InspectorField';

interface InspectorProps {
  node: SceneNode;
  canDelete: boolean;
  breakpoints: Breakpoint[];
  activeBreakpointId: string | null;
  onActivateBreakpoint: (breakpointId: string | null) => void;
  /** Edit a base prop (base mode). */
  onChange: (property: string, value: unknown) => void;
  /** Edit a prop at the active breakpoint (writes an override). */
  onChangeAtBreakpoint: (breakpointId: string, property: string, value: unknown) => void;
  onClearOverride: (breakpointId: string, property: string) => void;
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

/**
 * Property inspector with breakpoint editing (M2 #14, ADR-0003/0005): the
 * scope selector picks Base or a breakpoint; at a breakpoint, fields show
 * effective (cascaded) values, source badges (overridden here / inherited
 * from …), per-breakpoint override counts, and an overrides-only filter.
 * Edits at a breakpoint write overrides; Reset clears the active override.
 */
export function Inspector({
  node,
  canDelete,
  breakpoints,
  activeBreakpointId,
  onActivateBreakpoint,
  onChange,
  onChangeAtBreakpoint,
  onClearOverride,
  onRename,
  onDelete,
}: InspectorProps) {
  const def = resolveNodeDef(node.type);
  const [overridesOnly, setOverridesOnly] = useState(false);
  const enabled = breakpoints.filter((bp) => bp.enabled);
  const active = breakpoints.find((bp) => bp.id === activeBreakpointId) ?? null;
  const counts = useMemo(() => overrideCounts(node), [node]);

  const effectiveProps = useMemo(
    () => resolveEffectiveProps(node, breakpoints, activeBreakpointId),
    [node, breakpoints, activeBreakpointId],
  );

  const isOverriddenHere = (property: string) =>
    active !== null &&
    resolveProperty(node, breakpoints, active.id, property).source === active.id;

  const visibleProperties = def.properties.filter(isInspectorProperty).filter((property) => {
    if (!overridesOnly) return true;
    return active
      ? isOverriddenHere(property.name)
      : Object.values(node.overrides ?? {}).some((bucket) => property.name in bucket);
  });
  const groups = groupProperties(visibleProperties);

  const badgeFor = (property: PropertyDef): { text: string; tone: 'accent' | 'muted' } | null => {
    if (!active) return null;
    const { source } = resolveProperty(node, breakpoints, active.id, property.name);
    if (source === active.id) return { text: 'Overridden here', tone: 'accent' };
    if (source !== 'base') {
      const sourceBp = breakpoints.find((bp) => bp.id === source);
      return { text: `Inherited from ${sourceBp?.name ?? source}`, tone: 'muted' };
    }
    return null;
  };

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
          <span className="node-meta-sep">/</span>
          <span>{active ? `Editing: ${active.name}` : 'Base props'}</span>
        </div>
        {canDelete && (
          <button type="button" className="button danger" onClick={onDelete}>
            Delete node
          </button>
        )}
      </div>

      <div className="inspector-breakpoint-bar">
        <label className="inspector-scope-label" htmlFor="inspector-scope">
          Editing
        </label>
        <select
          id="inspector-scope"
          aria-label="Editing breakpoint"
          value={activeBreakpointId ?? ''}
          onChange={(event) => onActivateBreakpoint(event.target.value || null)}
        >
          <option value="">Base</option>
          {enabled.map((bp) => (
            <option key={bp.id} value={bp.id}>
              {bp.name} ({bp.width}px)
            </option>
          ))}
        </select>
        <label className="inspector-filter">
          <input
            type="checkbox"
            checked={overridesOnly}
            onChange={(event) => setOverridesOnly(event.target.checked)}
          />
          Overrides only
        </label>
      </div>

      <div className="inspector-counts" aria-label="Override counts per breakpoint">
        {enabled.map((bp) => (
          <button
            key={bp.id}
            type="button"
            className={`override-chip${bp.id === activeBreakpointId ? ' is-active' : ''}`}
            aria-current={bp.id === activeBreakpointId || undefined}
            onClick={() => onActivateBreakpoint(bp.id)}
          >
            {bp.name} {counts[bp.id] ?? 0}
          </button>
        ))}
      </div>

      {visibleProperties.length === 0 && (
        <p className="inspector-empty">
          {overridesOnly ? 'No overridden properties for this scope.' : 'This node has no editable properties.'}
        </p>
      )}

      {groups.map(([group, groupProps]) => (
        <section key={group} className="inspector-group">
          <h3 className="inspector-group-title">
            <span>{group}</span>
            {group === 'Advanced' && <span className="badge">Advanced</span>}
          </h3>
          {groupProps.map((property) => {
            const badge = badgeFor(property);
            const overriddenHere = active !== null && badge?.tone === 'accent';
            return (
              <InspectorField
                key={property.name}
                property={property}
                value={effectiveProps[property.name]}
                badgeText={badge?.text}
                badgeTone={badge?.tone}
                onReset={
                  overriddenHere && active
                    ? () => onClearOverride(active.id, property.name)
                    : undefined
                }
                onChange={(value) =>
                  active
                    ? onChangeAtBreakpoint(active.id, property.name, value)
                    : onChange(property.name, value)
                }
              />
            );
          })}
        </section>
      ))}
    </div>
  );
}
