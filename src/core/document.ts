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

export function findNode(root: SceneNode, id: string): SceneNode | undefined {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return undefined;
}

export function findParent(root: SceneNode, id: string): SceneNode | undefined {
  for (const child of root.children) {
    if (child.id === id) return root;
    const found = findParent(child, id);
    if (found) return found;
  }
  return undefined;
}

/** Walk the tree and replace one node, sharing untouched branches. */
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

  return changed ? { ...root, children } : root;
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
    const children: SceneNode[] = [];
    for (const child of node.children) {
      if (child.id === id) {
        changed = true;
        continue;
      }
      const next = strip(child);
      if (next !== child) changed = true;
      children.push(next);
    }
    return changed ? { ...node, children } : node;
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
