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
