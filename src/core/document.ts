import { clearOverride, setOverride } from './breakpoints';
import { parentViolation, subtreeInternalViolation, subtreeViolation } from './constraints';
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
  const idMap = new Map<string, string>();
  const cloneInner = (source: SceneNode): SceneNode => {
    const newId = uid();
    idMap.set(source.id, newId);
    const clone: SceneNode = {
      ...source,
      id: newId,
      props: cloneProps(source.props),
      children: source.children.map(cloneInner),
    };
    if (source.overrides) {
      clone.overrides = Object.fromEntries(
        Object.entries(source.overrides).map(([bp, values]) => [bp, cloneProps(values)]),
      );
    }
    if (source.stateProps) {
      clone.stateProps = Object.fromEntries(
        Object.entries(source.stateProps).map(([state, values]) => [state, cloneProps(values ?? {})]),
      );
    }
    if (source.actions) {
      clone.actions = source.actions.map((action) => ({ ...action }));
    }
    if (source.component) {
      clone.component = { ...source.component };
      if (source.component.overrides) clone.component.overrides = cloneProps(source.component.overrides);
      if (source.component.actionOverrides) {
        clone.component.actionOverrides = source.component.actionOverrides.map((a) => ({ ...a }));
      }
      if (source.component.slots) {
        clone.component.slots = Object.fromEntries(
          Object.entries(source.component.slots).map(([name, children]) => [
            name,
            children.map(cloneInner),
          ]),
        );
      }
    }
    if (source.editor) clone.editor = { ...source.editor };
    return clone;
  };
  const result = cloneInner(node);
  // Remap action targets that pointed inside the cloned subtree to the
  // fresh ids (duplicating a modal keeps its open/close wiring internal);
  // targets outside keep pointing at the originals.
  const remap = (current: SceneNode): void => {
    if (current.actions) {
      for (const action of current.actions) {
        if (action.targetId && idMap.has(action.targetId)) action.targetId = idMap.get(action.targetId);
      }
    }
    for (const child of current.children) remap(child);
    if (current.component?.actionOverrides) {
      for (const action of current.component.actionOverrides) {
        if (action.targetId && idMap.has(action.targetId)) action.targetId = idMap.get(action.targetId);
      }
    }
    if (current.component?.slots) {
      for (const slotChildren of Object.values(current.component.slots)) slotChildren.forEach(remap);
    }
  };
  remap(result);
  return result;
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
): { root: SceneNode; pastedIds: string[]; skipped: string[] } {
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
  const skipped: string[] = [];
  for (const placement of placements) {
    const clone = cloneWithNewIds(placement.source);
    const parent = findNode(nextRoot, placement.parentId);
    // Hard nesting rules (Req 8): a paste that would create a new
    // violation is skipped with a message instead of landing broken.
    // Slot destinations render through definition placeholders, so only
    // the subtree's internal edges are checked there.
    const violation = !parent
      ? 'Paste destination no longer exists.'
      : placement.list === 'children'
        ? subtreeViolation(parent, clone)
        : subtreeInternalViolation(clone);
    if (violation) {
      skipped.push(violation);
      continue;
    }
    const key = `${placement.parentId}|${placement.list}`;
    const offset = offsets.get(key) ?? 0;
    offsets.set(key, offset + 1);
    nextRoot = insertIntoList(nextRoot, placement.parentId, placement.list, clone, placement.index + offset);
    pastedIds.push(clone.id);
  }
  return { root: nextRoot, pastedIds, skipped };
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
  // Hard nesting rules (Req 8): inserting a subtree that would create a
  // new violation throws; the UI surfaces the message and adds nothing.
  const parent = findNode(root, parentId);
  if (parent) {
    const violation = subtreeViolation(parent, node);
    if (violation) throw new Error(violation);
  }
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
  const destination = findNode(root, parentId);
  if (!destination) return root;
  // Destination edge only: the subtree's internal edges are unchanged by a
  // move (pre-existing internal violations stay grandfathered).
  const violation = parentViolation(destination, node.type);
  if (violation) throw new Error(violation);
  return insertIntoList(removeNode(root, id), parentId, 'children', node, index);
}

export type DropZone = 'before' | 'after' | 'inside';

export interface DropTarget {
  parentId: string;
  list: string;
  index: number;
}

/**
 * Resolve a before/after/inside drop on `targetId` to a parent + index
 * (shared by palette drag, hierarchy drag and canvas move, Req 11-13).
 * Root before/after collapse to inside-root edges.
 */
export function resolveDropTarget(root: SceneNode, targetId: string, zone: DropZone): DropTarget | null {
  const target = findNode(root, targetId);
  if (!target) return null;
  if (zone === 'inside') {
    return { parentId: target.id, list: 'children', index: target.children.length };
  }
  const located = locateInLists(root, targetId);
  if (!located) {
    // Target is the root: before = first child slot, after = last.
    return { parentId: root.id, list: 'children', index: zone === 'before' ? 0 : root.children.length };
  }
  return {
    parentId: located.parentId,
    list: located.list,
    index: zone === 'before' ? located.index : located.index + 1,
  };
}

/** Topmost ids (no ancestor in the set), in `ids` order. */
function topmostIds(root: SceneNode, ids: readonly string[]): string[] {
  const unique = [...new Set(ids)];
  return unique.filter(
    (id) =>
      !unique.some((other) => {
        if (other === id) return false;
        let ancestor = findParent(root, id);
        while (ancestor) {
          if (ancestor.id === other) return true;
          ancestor = findParent(root, ancestor.id);
        }
        return false;
      }),
  );
}

/**
 * Move a set of nodes (the selection set, Req 12) to a destination
 * parent/index. Destination-edge violations throw; internal edges of
 * moved subtrees are grandfathered. Index refers to the list *before*
 * removal (as produced by `resolveDropTarget`).
 */
export function moveNodes(
  root: SceneNode,
  ids: readonly string[],
  parentId: string,
  index: number,
  list = 'children',
): SceneNode {
  const topmost = topmostIds(root, ids).filter((id) => id !== root.id);
  if (topmost.length === 0) return root;
  const destination = findNode(root, parentId);
  if (!destination) return root;
  for (const id of topmost) {
    const node = findNode(root, id);
    if (!node) continue;
    if (findNode(node, parentId)) continue; // into own descendant: skip silently
    if (list === 'children') {
      const violation = parentViolation(destination, node.type);
      if (violation) throw new Error(violation);
    }
  }
  const movable = topmost
    .filter((id) => {
      const node = findNode(root, id);
      return node !== undefined && !findNode(node, parentId);
    })
    // Preserve document order regardless of selection click order.
    .sort((a, b) => flattenNodeIds(root).indexOf(a) - flattenNodeIds(root).indexOf(b));
  if (movable.length === 0) return root;
  let removedBefore = 0;
  for (const id of movable) {
    const located = locateInLists(root, id);
    if (located && located.parentId === parentId && located.list === list && located.index < index) {
      removedBefore += 1;
    }
  }
  const nodes = movable.map((id) => findNode(root, id)).filter((n): n is SceneNode => n !== undefined);
  let next = root;
  for (const id of movable) next = removeNode(next, id);
  let insertAt = Math.max(0, index - removedBefore);
  for (const node of nodes) {
    next = insertIntoList(next, parentId, list, node, insertAt);
    insertAt += 1;
  }
  return next;
}

/** Swap a node with its previous/next sibling in the same list. */
export function swapWithSibling(root: SceneNode, id: string, direction: -1 | 1): SceneNode {
  const located = locateInLists(root, id);
  if (!located) return root;
  const parent = findNode(root, located.parentId);
  if (!parent) return root;
  const listNodes =
    located.list === 'children'
      ? parent.children
      : (parent.component?.slots?.[located.list] ?? []);
  const other = listNodes[located.index + direction];
  if (!other) return root;
  const next = moveNodes(root, [id], located.parentId, located.index + direction + (direction === 1 ? 1 : 0), located.list);
  return next;
}

/** Indent: become the last child of the previous sibling (Req 32). */
export function indentNode(root: SceneNode, id: string): SceneNode {
  const located = locateInLists(root, id);
  if (!located || located.index === 0) return root;
  const parent = findNode(root, located.parentId);
  if (!parent) return root;
  const listNodes =
    located.list === 'children' ? parent.children : (parent.component?.slots?.[located.list] ?? []);
  const previous = listNodes[located.index - 1];
  if (!previous) return root;
  return moveNodes(root, [id], previous.id, previous.children.length);
}

/** Outdent: move out to after the parent in the grandparent (Req 32). */
export function outdentNode(root: SceneNode, id: string): SceneNode {
  const located = locateInLists(root, id);
  if (!located) return root;
  const parent = findNode(root, located.parentId);
  if (!parent || parent.id === root.id) return root;
  const parentLocated = locateInLists(root, parent.id);
  if (!parentLocated) return root;
  return moveNodes(root, [id], parentLocated.parentId, parentLocated.index + 1, parentLocated.list);
}

/**
 * Wrap the selection in a Stack (Ctrl+G, Req 34): selected nodes keep
 * document order inside a fresh stack inserted at the first node's
 * position. Selection must share destination-edge validity against the
 * stack (e.g. list items cannot be grouped into a Stack).
 */
export function groupSelection(
  root: SceneNode,
  ids: readonly string[],
): { root: SceneNode; wrapperId: string | null } {
  const ordered = flattenNodeIds(root).filter((id) => ids.includes(id));
  const topmost = topmostIds(root, ordered).filter((id) => id !== root.id);
  if (topmost.length === 0) return { root, wrapperId: null };
  const firstLocated = locateInLists(root, topmost[0]);
  if (!firstLocated) return { root, wrapperId: null };
  const wrapper = createNode('stack', { name: 'Group' });
  for (const id of topmost) {
    const node = findNode(root, id);
    if (!node) continue;
    const violation = parentViolation(wrapper, node.type);
    if (violation) throw new Error(violation);
  }
  const nodes = topmost.map((id) => findNode(root, id)).filter((n): n is SceneNode => n !== undefined);
  let next = root;
  for (const id of topmost) next = removeNode(next, id);
  if (!findNode(next, firstLocated.parentId)) return { root, wrapperId: null };
  // The first topmost node is earliest in document order, so no removed
  // sibling sits before its slot: its index is still the insert point.
  next = insertIntoList(
    next,
    firstLocated.parentId,
    firstLocated.list,
    { ...wrapper, children: nodes },
    firstLocated.index,
  );
  return { root: next, wrapperId: wrapper.id };
}

/** Ungroup (Ctrl+Shift+G): replace a node with its children in-layer. */
export function ungroupNode(root: SceneNode, id: string): SceneNode {
  const located = locateInLists(root, id);
  if (!located) return root;
  const node = findNode(root, id);
  const parent = findNode(root, located.parentId);
  if (!node || !parent || id === root.id) return root;
  for (const child of node.children) {
    const violation = parentViolation(parent, child.type);
    if (violation) throw new Error(violation);
  }
  let next = removeNode(root, id);
  node.children.forEach((child, i) => {
    next = insertIntoList(next, located.parentId, located.list, child, located.index + i);
  });
  return next;
}

/** Set collapsed/expanded on every node that has children (Expand/collapse all, Req 33). */
export function setCollapsedSubtree(root: SceneNode, collapsed: boolean): SceneNode {
  const walk = (node: SceneNode): SceneNode => {
    const hasChildren = node.children.length > 0 || Object.values(node.component?.slots ?? {}).some((l) => l.length > 0);
    let next: SceneNode = node;
    const children = node.children.map(walk);
    if (children.some((c, i) => c !== node.children[i])) next = { ...next, children };
    if (next.component?.slots) {
      const slots: Record<string, SceneNode[]> = {};
      let changed = false;
      for (const [name, slotChildren] of Object.entries(next.component.slots)) {
        slots[name] = slotChildren.map(walk);
        if (slots[name].some((c, i) => c !== slotChildren[i])) changed = true;
      }
      if (changed) next = { ...next, component: { ...next.component, slots } };
    }
    if (hasChildren && next.editor?.collapsed !== collapsed) {
      next = { ...next, editor: { ...next.editor, collapsed } };
    }
    return next;
  };
  return walk(root);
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
