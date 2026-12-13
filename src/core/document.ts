import { clearOverride, setOverride } from './breakpoints';
import { resolveNodeDef } from './registry';
import type { BuilderDocument, PropertyValue, SceneNode } from './types';

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

/** Create a node with every property set to its default. */
export function createNode(type: string, overrides: Partial<SceneNode> = {}): SceneNode {
  const def = resolveNodeDef(type);
  const props: Record<string, PropertyValue> = {};
  for (const property of def.properties) {
    props[property.name] = property.default as PropertyValue;
  }
  Object.assign(props, def.defaults?.props);

  return {
    id: uid(),
    type,
    name: def.defaults?.name ?? def.label,
    props,
    children: [],
    ...overrides,
  };
}

export function createDocument(): BuilderDocument {
  return {
    version: 1,
    name: 'Untitled site',
    root: createNode('page', { name: 'Page' }),
    updatedAt: new Date().toISOString(),
  };
}

/** Every child list of a node: its own children plus any component-slot children. */
function childLists(node: SceneNode): SceneNode[][] {
  const lists = [node.children];
  if (node.component?.slots) lists.push(...Object.values(node.component.slots));
  return lists;
}

export function findNode(root: SceneNode, id: string): SceneNode | undefined {
  if (root.id === id) return root;
  for (const list of childLists(root)) {
    for (const child of list) {
      const found = findNode(child, id);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Deep-clone a subtree with fresh ids for every node (copy/paste).
 * Token refs and slot children are cloned too; the source is untouched.
 */
export function cloneWithNewIds(node: SceneNode): SceneNode {
  const cloneProps = (props: Record<string, PropertyValue>) =>
    Object.fromEntries(
      Object.entries(props).map(([key, value]) => [key, typeof value === 'object' ? { ...value } : value]),
    );
  const clone: SceneNode = {
    ...node,
    id: uid(),
    props: cloneProps(node.props),
    children: node.children.map(cloneWithNewIds),
  };
  if (node.overrides) {
    clone.overrides = Object.fromEntries(
      Object.entries(node.overrides).map(([bp, values]) => [bp, cloneProps(values)]),
    );
  }
  if (node.component) {
    clone.component = { ...node.component };
    if (node.component.overrides) clone.component.overrides = cloneProps(node.component.overrides);
    if (node.component.slots) {
      clone.component.slots = Object.fromEntries(
        Object.entries(node.component.slots).map(([name, children]) => [
          name,
          children.map(cloneWithNewIds),
        ]),
      );
    }
  }
  if (node.editor) clone.editor = { ...node.editor };
  return clone;
}

type ChildListRef = { parentId: string; list: string };

function locateInLists(
  root: SceneNode,
  id: string,
): (ChildListRef & { index: number }) | null {
  const walk = (node: SceneNode): (ChildListRef & { index: number }) | null => {
    const childIndex = node.children.findIndex((child) => child.id === id);
    if (childIndex >= 0) return { parentId: node.id, list: 'children', index: childIndex };
    if (node.component?.slots) {
      for (const [slotName, slotChildren] of Object.entries(node.component.slots)) {
        const slotIndex = slotChildren.findIndex((child) => child.id === id);
        if (slotIndex >= 0) return { parentId: node.id, list: slotName, index: slotIndex };
      }
    }
    for (const list of childLists(node)) {
      for (const child of list) {
        const found = walk(child);
        if (found) return found;
      }
    }
    return null;
  };
  return walk(root);
}

function insertIntoList(
  root: SceneNode,
  parentId: string,
  list: string,
  node: SceneNode,
  index: number,
): SceneNode {
  return updateNode(root, parentId, (parent) => {
    if (list === 'children') {
      const children = [...parent.children];
      children.splice(index, 0, node);
      return { ...parent, children };
    }
    const slotChildren = parent.component?.slots?.[list];
    if (!slotChildren || !parent.component) return parent;
    const nextSlot = [...slotChildren];
    nextSlot.splice(index, 0, node);
    return {
      ...parent,
      component: { ...parent.component, slots: { ...parent.component.slots, [list]: nextSlot } },
    };
  });
}

/**
 * Paste copied subtrees into a tree (copy/paste): only topmost selected
 * sources are pasted (an ancestor already carries its descendants), each
 * clone lands right after its source in the source's original parent list
 * (children or component slot), with fresh ids. Sources no longer in the
 * tree fall back to the end of the root's children.
 */
export function pasteSubtrees(
  root: SceneNode,
  sources: readonly SceneNode[],
): { root: SceneNode; pastedIds: string[] } {
  const isAncestor = (ancestorId: string, id: string): boolean => {
    let current = findParent(root, id);
    while (current) {
      if (current.id === ancestorId) return true;
      current = findParent(root, current.id);
    }
    return false;
  };
  const topmost = sources.filter(
    (source) => !sources.some((other) => other.id !== source.id && isAncestor(other.id, source.id)),
  );

  const placements = topmost.map((source) => {
    const located = locateInLists(root, source.id);
    return {
      source,
      parentId: located?.parentId ?? root.id,
      list: located?.list ?? 'children',
      index: located ? located.index + 1 : root.children.length,
    };
  });

  const offsets = new Map<string, number>();
  let nextRoot = root;
  const pastedIds: string[] = [];
  for (const placement of placements) {
    const clone = cloneWithNewIds(placement.source);
    const key = `${placement.parentId}|${placement.list}`;
    const offset = offsets.get(key) ?? 0;
    offsets.set(key, offset + 1);
    nextRoot = insertIntoList(nextRoot, placement.parentId, placement.list, clone, placement.index + offset);
    pastedIds.push(clone.id);
  }
  return { root: nextRoot, pastedIds };
}

/**
 * Shift-range selection over a flattened visible id list. `additive`
 * (Ctrl+Shift) unions the range with the existing selection in flat order.
 */
export function rangeSelection(
  flatIds: readonly string[],
  existing: readonly string[],
  anchorId: string | null,
  targetId: string,
  additive: boolean,
): string[] {
  const anchor = anchorId ? flatIds.indexOf(anchorId) : -1;
  const target = flatIds.indexOf(targetId);
  if (target === -1) return [...existing];
  if (anchor === -1) {
    return additive ? [...existing.filter((id) => id !== targetId), targetId] : [targetId];
  }
  const [from, to] = anchor < target ? [anchor, target] : [target, anchor];
  const range = flatIds.slice(from, to + 1);
  if (!additive) return range;
  const union = new Set([...existing, ...range]);
  const ordered = flatIds.filter((id) => union.has(id));
  for (const id of existing) if (!ordered.includes(id)) ordered.push(id);
  return ordered;
}

/** Flatten a tree to node ids in document order (children, then slot children). */
export function flattenNodeIds(root: SceneNode): string[] {
  const ids: string[] = [];
  const walk = (node: SceneNode): void => {
    ids.push(node.id);
    for (const child of node.children) walk(child);
    if (node.component?.slots) {
      for (const slotChildren of Object.values(node.component.slots)) {
        for (const child of slotChildren) walk(child);
      }
    }
  };
  walk(root);
  return ids;
}

export function findParent(root: SceneNode, id: string): SceneNode | undefined {
  for (const list of childLists(root)) {
    for (const child of list) {
      if (child.id === id) return root;
      const found = findParent(child, id);
      if (found) return found;
    }
  }
  return undefined;
}

/** Walk the tree (including slot children) and replace one node, sharing untouched branches. */
export function updateNode(
  root: SceneNode,
  id: string,
  update: (node: SceneNode) => SceneNode,
): SceneNode {
  if (root.id === id) return update(root);

  let changed = false;
  const children = root.children.map((child) => {
    const next = updateNode(child, id, update);
    if (next !== child) changed = true;
    return next;
  });
  let next: SceneNode = changed ? { ...root, children } : root;

  const rootComponent = root.component;
  if (rootComponent?.slots) {
    const slots: Record<string, SceneNode[]> = {};
    let slotsChanged = false;
    for (const [name, slotChildren] of Object.entries(rootComponent.slots)) {
      slots[name] = slotChildren.map((child) => {
        const updated = updateNode(child, id, update);
        if (updated !== child) slotsChanged = true;
        return updated;
      });
    }
    if (slotsChanged) {
      changed = true;
      next = { ...next, component: { ...rootComponent, slots } };
    }
  }

  return changed ? next : root;
}

export function insertNode(
  root: SceneNode,
  parentId: string,
  node: SceneNode,
  index = -1,
): SceneNode {
  return updateNode(root, parentId, (parent) => {
    const children = [...parent.children];
    if (index < 0 || index >= children.length) {
      children.push(node);
    } else {
      children.splice(index, 0, node);
    }
    return { ...parent, children };
  });
}

export function removeNode(root: SceneNode, id: string): SceneNode {
  if (root.id === id) return root; // never remove the root

  const strip = (node: SceneNode): SceneNode => {
    let changed = false;
    const stripList = (list: SceneNode[]): SceneNode[] =>
      list.flatMap((child) => {
        if (child.id === id) {
          changed = true;
          return [];
        }
        const next = strip(child);
        if (next !== child) changed = true;
        return [next];
      });
    const children = stripList(node.children);
    let next: SceneNode = changed ? { ...node, children } : node;

    const nodeComponent = node.component;
    if (nodeComponent?.slots) {
      const slots: Record<string, SceneNode[]> = {};
      let slotsChanged = false;
      for (const [name, slotChildren] of Object.entries(nodeComponent.slots)) {
        slots[name] = stripList(slotChildren);
        if (slots[name].length !== slotChildren.length || slots[name].some((c, i) => c !== slotChildren[i])) {
          slotsChanged = true;
        }
      }
      if (slotsChanged) {
        changed = true;
        next = { ...next, component: { ...nodeComponent, slots } };
      }
    }
    return changed ? next : node;
  };

  return strip(root);
}

export function moveNode(
  root: SceneNode,
  id: string,
  parentId: string,
  index: number,
): SceneNode {
  const node = findNode(root, id);
  if (!node || id === parentId) return root;
  // Moving a node into itself or its own descendant would delete the subtree:
  // after removal the target parent no longer exists. Reject as a no-op.
  if (findNode(node, parentId)) return root;
  return insertNode(removeNode(root, id), parentId, node, index);
}

function withRoot(document: BuilderDocument, root: SceneNode): BuilderDocument {
  return { ...document, root, updatedAt: new Date().toISOString() };
}

export function updateProperty(
  document: BuilderDocument,
  nodeId: string,
  property: string,
  value: PropertyValue,
): BuilderDocument {
  return withRoot(
    document,
    updateNode(document.root, nodeId, (node) => ({
      ...node,
      props: { ...node.props, [property]: value },
    })),
  );
}

/** Set a per-breakpoint override on a node (see `breakpoints.ts`). */
export function updatePropertyOverride(
  document: BuilderDocument,
  nodeId: string,
  breakpointId: string,
  property: string,
  value: PropertyValue,
): BuilderDocument {
  return withRoot(
    document,
    updateNode(document.root, nodeId, (node) => setOverride(node, breakpointId, property, value)),
  );
}

/** Clear one override, or all overrides for a breakpoint when property is omitted. */
export function clearPropertyOverride(
  document: BuilderDocument,
  nodeId: string,
  breakpointId: string,
  property?: string,
): BuilderDocument {
  return withRoot(
    document,
    updateNode(document.root, nodeId, (node) => clearOverride(node, breakpointId, property)),
  );
}

export function renameNode(
  document: BuilderDocument,
  nodeId: string,
  name: string,
): BuilderDocument {
  return withRoot(
    document,
    updateNode(document.root, nodeId, (node) => ({ ...node, name })),
  );
}

export function addChildNode(
  document: BuilderDocument,
  parentId: string,
  node: SceneNode,
): BuilderDocument {
  return withRoot(document, insertNode(document.root, parentId, node));
}

export function deleteNode(document: BuilderDocument, nodeId: string): BuilderDocument {
  return withRoot(document, removeNode(document.root, nodeId));
}

export function toggleCollapsed(document: BuilderDocument, nodeId: string): BuilderDocument {
  return withRoot(
    document,
    updateNode(document.root, nodeId, (node) => ({
      ...node,
      editor: { ...node.editor, collapsed: !node.editor?.collapsed },
    })),
  );
}
