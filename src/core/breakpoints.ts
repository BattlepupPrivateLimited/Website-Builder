import type { Breakpoint, PropertyValue, SceneNode } from './types';

/**
 * Breakpoints and mobile-first override resolution (ADR-0003, SPEC-0001).
 *
 * A node stores base props plus per-breakpoint overrides. The effective value
 * at a breakpoint is the nearest override at an enabled breakpoint with a
 * width <= the target width, falling back to the base. Disabled breakpoints
 * are skipped during resolution (their overrides are retained, so re-enabling
 * restores them); removing a breakpoint drops its overrides (see
 * `pruneBreakpointOverrides`).
 */

export const DEFAULT_BREAKPOINTS: Breakpoint[] = [
  { id: 'mobile', name: 'Mobile', width: 375, enabled: true },
  { id: 'tablet', name: 'Tablet', width: 768, enabled: true },
  { id: 'desktop', name: 'Desktop', width: 1280, enabled: true },
  { id: 'wide', name: 'Wide', width: 1536, enabled: true },
];

function assertValidBreakpoint(bp: Breakpoint): void {
  if (!bp.id.trim()) throw new Error('Breakpoint id must not be empty.');
  if (!bp.name.trim()) throw new Error(`Breakpoint ${bp.id} must have a name.`);
  if (!Number.isFinite(bp.width) || bp.width <= 0) {
    throw new Error(`Breakpoint ${bp.id} width must be a positive number.`);
  }
}

/** Return a copy sorted ascending by width, rejecting ambiguous lists. */
export function sortBreakpoints(breakpoints: readonly Breakpoint[]): Breakpoint[] {
  const seenIds = new Set<string>();
  const seenWidths = new Set<number>();
  for (const bp of breakpoints) {
    assertValidBreakpoint(bp);
    if (seenIds.has(bp.id)) throw new Error(`duplicate breakpoint id: ${bp.id}`);
    seenIds.add(bp.id);
    if (seenWidths.has(bp.width)) throw new Error(`duplicate breakpoint width: ${bp.width}`);
    seenWidths.add(bp.width);
  }
  return [...breakpoints].sort((a, b) => a.width - b.width);
}

/** Insert or replace a breakpoint by id, keeping the list sorted. */
export function upsertBreakpoint(breakpoints: readonly Breakpoint[], bp: Breakpoint): Breakpoint[] {
  return sortBreakpoints([...breakpoints.filter((b) => b.id !== bp.id), bp]);
}

export function setBreakpointEnabled(
  breakpoints: readonly Breakpoint[],
  id: string,
  enabled: boolean,
): Breakpoint[] {
  if (!breakpoints.some((b) => b.id === id)) throw new Error(`unknown breakpoint: ${id}`);
  return sortBreakpoints(
    breakpoints.map((b) => (b.id === id ? { ...b, enabled } : b)),
  );
}

/** Remove a breakpoint from the list. Drop any node overrides separately. */
export function removeBreakpoint(breakpoints: readonly Breakpoint[], id: string): Breakpoint[] {
  if (!breakpoints.some((b) => b.id === id)) throw new Error(`unknown breakpoint: ${id}`);
  return breakpoints.filter((b) => b.id !== id);
}

export interface ResolvedProperty {
  value: PropertyValue | undefined;
  /** Breakpoint id the value came from, or 'base' when inherited from base. */
  source: string;
}

function targetWidth(breakpoints: readonly Breakpoint[], targetId: string | null): number | null {
  if (targetId === null) return null;
  const target = breakpoints.find((b) => b.id === targetId);
  if (!target) throw new Error(`unknown breakpoint: ${targetId}`);
  return target.width;
}

/**
 * Resolve one property at a target breakpoint (null = base only).
 * The target may itself be disabled; enabled overrides at or below its
 * width still apply.
 */
export function resolveProperty(
  node: SceneNode,
  breakpoints: readonly Breakpoint[],
  targetId: string | null,
  property: string,
): ResolvedProperty {
  const width = targetWidth(breakpoints, targetId);
  if (width !== null && node.overrides) {
    const candidates = sortBreakpoints(breakpoints)
      .filter((b) => b.enabled && b.width <= width)
      .reverse();
    for (const bp of candidates) {
      const values = node.overrides[bp.id];
      if (values && Object.hasOwn(values, property)) {
        return { value: values[property], source: bp.id };
      }
    }
  }
  return { value: node.props[property], source: 'base' };
}

/** Effective props at a target breakpoint: base merged with the cascade. */
export function resolveEffectiveProps(
  node: SceneNode,
  breakpoints: readonly Breakpoint[],
  targetId: string | null,
): Record<string, PropertyValue> {
  targetWidth(breakpoints, targetId); // validates the target
  const keys = new Set(Object.keys(node.props));
  for (const values of Object.values(node.overrides ?? {})) {
    for (const key of Object.keys(values)) keys.add(key);
  }
  const effective: Record<string, PropertyValue> = {};
  for (const key of keys) {
    const { value } = resolveProperty(node, breakpoints, targetId, key);
    if (value !== undefined) effective[key] = value;
  }
  return effective;
}

/** Set (or replace) one override. Immutable; returns the same node on no change. */
export function setOverride(
  node: SceneNode,
  breakpointId: string,
  property: string,
  value: PropertyValue,
): SceneNode {
  if (node.overrides?.[breakpointId]?.[property] === value) return node;
  return {
    ...node,
    overrides: {
      ...node.overrides,
      [breakpointId]: { ...node.overrides?.[breakpointId], [property]: value },
    },
  };
}

/** Clear one override, or all overrides for a breakpoint when property is omitted. */
export function clearOverride(
  node: SceneNode,
  breakpointId: string,
  property?: string,
): SceneNode {
  const bucket = node.overrides?.[breakpointId];
  if (!bucket || (property !== undefined && !Object.hasOwn(bucket, property))) return node;

  const overrides = { ...node.overrides };
  if (property === undefined) {
    delete overrides[breakpointId];
  } else {
    const rest = { ...bucket };
    delete rest[property];
    if (Object.keys(rest).length === 0) delete overrides[breakpointId];
    else overrides[breakpointId] = rest;
  }
  const next: SceneNode = { ...node };
  if (Object.keys(overrides).length === 0) delete next.overrides;
  else next.overrides = overrides;
  return next;
}

/** Drop every override stored under a removed breakpoint, across the tree. */
export function pruneBreakpointOverrides(root: SceneNode, breakpointId: string): SceneNode {
  const pruneNode = (node: SceneNode): SceneNode => {
    let next = node;
    if (node.overrides && Object.hasOwn(node.overrides, breakpointId)) {
      next = clearOverride(node, breakpointId);
    }
    let changed = next !== node;

    const children = next.children.map(pruneNode);
    if (children.some((child, i) => child !== next.children[i])) changed = true;
    if (changed) next = { ...next, children };

    if (next.component?.slots) {
      const slots: Record<string, SceneNode[]> = {};
      let slotsChanged = false;
      for (const [name, slotChildren] of Object.entries(next.component.slots)) {
        slots[name] = slotChildren.map(pruneNode);
        if (slots[name].some((child, i) => child !== slotChildren[i])) slotsChanged = true;
      }
      if (slotsChanged) {
        changed = true;
        next = { ...next, component: { ...next.component, slots } };
      }
    }
    return changed ? next : node;
  };
  return pruneNode(root);
}
