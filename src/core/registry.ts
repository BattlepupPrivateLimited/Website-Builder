import type { NodeDef } from './types';

const registry = new Map<string, NodeDef>();

export function registerNode(def: NodeDef): void {
  registry.set(def.type, def);
}

export function getNodeDef(type: string): NodeDef | undefined {
  return registry.get(type);
}

/** Like getNodeDef, but returns a generic container for unknown types. */
export function resolveNodeDef(type: string): NodeDef {
  return (
    registry.get(type) ?? {
      type,
      label: type,
      category: 'Unknown',
      tag: 'div',
      properties: [],
    }
  );
}

/**
 * True when `type` is a phrasing (inline) element (SPEC-0006 R19). Inline
 * children of a text container render inside its content flow, in order.
 * Unknown types are treated as block so exports never silently inline them.
 */
export function isInlineNodeType(type: string): boolean {
  return registry.get(type)?.inline === true;
}

export function allNodeDefs(): NodeDef[] {
  return [...registry.values()];
}

/** Group registered nodes by category, preserving registration order. */
export function nodeDefsByCategory(): { category: string; defs: NodeDef[] }[] {
  const groups = new Map<string, NodeDef[]>();
  for (const def of registry.values()) {
    const group = groups.get(def.category) ?? [];
    group.push(def);
    groups.set(def.category, group);
  }
  return [...groups.entries()].map(([category, defs]) => ({ category, defs }));
}
