import { useEffect, useMemo, useState } from 'react';
import {
  overrideCounts,
  resolveEffectiveProps,
  resolveProperty,
} from '../core/breakpoints';
import { isInspectorProperty } from '../core/properties';
import { resolveNodeDef } from '../core/registry';
import { PropertyUsage, type Breakpoint, type PropertyDef, type SceneNode, type TokenGroup } from '../core/types';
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
  /** Project token groups for Raw/Token pickers (SPEC-0002). */
  tokenGroups?: readonly TokenGroup[];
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

function groupOf(property: PropertyDef): string {
  // Advanced-flagged properties always fold into the Advanced group.
  if ((property.usage ?? 0) & PropertyUsage.Advanced) return 'Advanced';
  return property.group ?? 'General';
}

function groupProperties(properties: PropertyDef[]): [string, PropertyDef[]][] {
  const groups = new Map<string, PropertyDef[]>();
  for (const property of properties) {
    const group = groupOf(property);
    const list = groups.get(group) ?? [];
    list.push(property);
    groups.set(group, list);
  }
  const orderOf = (group: string) => {
    const index = GROUP_ORDER.indexOf(group);
    return index === -1 ? GROUP_ORDER.length : index;
  };
  return [...groups.entries()].sort(([a], [b]) => orderOf(a) - orderOf(b));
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
  tokenGroups,
}: InspectorProps) {
  const def = resolveNodeDef(node.type);
  const [overridesOnly, setOverridesOnly] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  useEffect(() => setOverridesOnly(false), [node.id]);

  const enabled = breakpoints.filter((bp) => bp.enabled);
  // A disabled active breakpoint cannot be edited (resolution skips it):
  // fall back to Base editing instead of orphaning the scope selector.
  const active = enabled.find((bp) => bp.id === activeBreakpointId) ?? null;
  const activeId = active?.id ?? null;

  const inspectorNames = useMemo(
    () => new Set(def.properties.filter(isInspectorProperty).map((p) => p.name)),
    [def],
  );
  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const bpId of Object.keys(overrideCounts(node))) {
      const visible = Object.keys(node.overrides?.[bpId] ?? {}).filter((key) =>
        inspectorNames.has(key),
      ).length;
      if (visible > 0) result[bpId] = visible;
    }
    return result;
  }, [node, inspectorNames]);

  const effectiveProps = useMemo(
    () => resolveEffectiveProps(node, breakpoints, activeId),
    [node, breakpoints, activeId],
  );

  const isOverriddenHere = (property: string) =>
    active !== null &&
    resolveProperty(node, breakpoints, active.id, property).source === active.id;

  // Overrides-only = overridden at the active breakpoint; disabled at Base.
  const visibleProperties = def.properties.filter(isInspectorProperty).filter((property) => {
    if (!overridesOnly || !active) return true;
    return isOverriddenHere(property.name);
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
          value={activeId ?? ''}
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
            disabled={!active}
            onChange={(event) => setOverridesOnly(event.target.checked)}
          />
          Overrides only
        </label>
      </div>

      <div className="inspector-counts" role="group" aria-label="Override counts per breakpoint">
        {enabled.map((bp) => (
          <button
            key={bp.id}
            type="button"
            className={`override-chip${bp.id === activeId ? ' is-active' : ''}`}
            aria-current={bp.id === activeId || undefined}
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
            {group === 'Advanced' ? (
              <button
                type="button"
                className="inspector-group-toggle"
                aria-expanded={advancedOpen}
                onClick={() => setAdvancedOpen((open) => !open)}
              >
                <span>Advanced</span>
                <span aria-hidden>{advancedOpen ? '▾' : '▸'}</span>
              </button>
            ) : (
              <span>{group}</span>
            )}
          </h3>
          {group === 'Advanced' && !advancedOpen
            ? null
            : groupProps.map((property) => {
            const badge = badgeFor(property);
            const overriddenHere = active !== null && badge?.tone === 'accent';
            return (
              <InspectorField
                key={property.name}
                property={property}
                value={effectiveProps[property.name]}
                badgeText={badge?.text}
                badgeTone={badge?.tone}
                tokenGroups={tokenGroups}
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
