import { describe, expect, it } from 'vitest';
import {
  addChildNode,
  cloneWithNewIds,
  clearPropertyOverride,
  createDocument,
  createNode,
  deleteNode,
  findNode,
  findParent,
  insertNode,
  moveNode,
  pasteSubtrees,
  rangeSelection,
  removeNode,
  renameNode,
  updateNode,
  updateProperty,
  updatePropertyOverride,
} from './document';
import { registerNode } from './registry';
import { exportedProp } from './properties';
import type { SceneNode } from './types';

registerNode({
  type: 'test/box',
  label: 'Box',
  category: 'Test',
  tag: 'div',
  properties: [exportedProp({ name: 'label', label: 'Label', type: 'string', default: 'box' })],
});

function tree(): SceneNode {
  return {
    id: 'root',
    type: 'page',
    name: 'Page',
    props: {},
    children: [
      { id: 'a', type: 'test/box', name: 'A', props: { label: 'a' }, children: [] },
      {
        id: 'inst',
        type: 'component',
        name: 'Card',
        props: {},
        children: [],
        component: {
          componentId: 'card',
          slots: { body: [{ id: 'slotted', type: 'test/box', name: 'S', props: { label: 's' }, children: [] }] },
        },
      },
    ],
  };
}

describe('scene tree operations', () => {
  it('creates nodes with registered defaults', () => {
    const node = createNode('test/box');
    expect(node.props).toEqual({ label: 'box' });
    expect(node.children).toEqual([]);
    expect(node.id).toBeTruthy();
  });

  it('finds nodes and parents, including inside component slots', () => {
    const root = tree();
    expect(findNode(root, 'slotted')?.name).toBe('S');
    expect(findParent(root, 'slotted')?.id).toBe('inst');
    expect(findParent(root, 'a')?.id).toBe('root');
    expect(findNode(root, 'missing')).toBeUndefined();
  });

  it('updates a node immutably and shares untouched branches', () => {
    const root = tree();
    const next = updateNode(root, 'a', (n) => ({ ...n, name: 'Renamed A' }));
    expect(next.children[0].name).toBe('Renamed A');
    expect(root.children[0].name).toBe('A');
    expect(next.children[1]).toBe(root.children[1]);
    expect(updateNode(root, 'missing', (n) => n)).toBe(root);
  });

  it('updates nodes inside slots immutably', () => {
    const root = tree();
    const next = updateNode(root, 'slotted', (n) => ({ ...n, props: { ...n.props, label: 'changed' } }));
    expect(findNode(next, 'slotted')?.props.label).toBe('changed');
    expect(findNode(root, 'slotted')?.props.label).toBe('s');
    expect(next.children[0]).toBe(root.children[0]);
  });

  it('inserts, moves and removes nodes without mutating input', () => {
    const root = tree();
    const extra: SceneNode = { id: 'x', type: 'test/box', name: 'X', props: {}, children: [] };
    const inserted = insertNode(root, 'root', extra, 1);
    expect(inserted.children.map((c) => c.id)).toEqual(['a', 'x', 'inst']);
    expect(root.children.map((c) => c.id)).toEqual(['a', 'inst']);

    const moved = moveNode(inserted, 'x', 'root', 0);
    expect(moved.children.map((c) => c.id)).toEqual(['x', 'a', 'inst']);

    const removed = removeNode(moved, 'x');
    expect(removed.children.map((c) => c.id)).toEqual(['a', 'inst']);
    expect(removeNode(root, 'root')).toBe(root); // root is never removed
    const slotRemoved = removeNode(root, 'slotted');
    expect(findNode(slotRemoved, 'slotted')).toBeUndefined();
    expect(findNode(root, 'slotted')).toBeDefined();
  });

  it('rejects moving a node into its own descendant instead of deleting it', () => {
    const root = tree();
    expect(moveNode(root, 'root', 'a', 0)).toBe(root);
    const nested: SceneNode = {
      id: 'outer',
      type: 'test/box',
      name: 'Outer',
      props: {},
      children: [{ id: 'inner', type: 'test/box', name: 'Inner', props: {}, children: [] }],
    };
    const withNested: SceneNode = { ...root, children: [...root.children, nested] };
    expect(moveNode(withNested, 'outer', 'inner', 0)).toBe(withNested);
  });

  it('moves nodes out of component slots', () => {
    const root = tree();
    const moved = moveNode(root, 'slotted', 'root', 0);
    expect(moved.children.map((c) => c.id)).toEqual(['slotted', 'a', 'inst']);
    expect(findNode(moved, 'slotted')).toBeDefined();
  });
});

describe('cloneWithNewIds (copy/paste)', () => {
  it('clones a subtree with fresh ids, preserving data and source identity', () => {
    const source = tree();
    const clone = cloneWithNewIds(source.children[1]);
    const collect = (n: SceneNode): string[] => [n.id, ...n.children.flatMap(collect)];
    const sourceIds = collect(source);
    const cloneIds = collect(clone);
    expect(cloneIds.every((id) => !sourceIds.includes(id))).toBe(true);
    expect(new Set(cloneIds).size).toBe(cloneIds.length);
    expect(clone.component?.slots?.body[0].props.label).toBe('s');
    expect(clone).not.toBe(source.children[1]);
    expect(source.children[1].component?.slots?.body[0].id).toBe('slotted');
  });
});

describe('pasteSubtrees', () => {
  it('pastes only topmost sources (no ancestor+descendant duplication)', () => {
    const root = tree();
    const inst = root.children[1];
    const slotted = inst.component!.slots!.body[0];
    const { root: next, pastedIds } = pasteSubtrees(root, [inst, slotted]);
    expect(next.children).toHaveLength(3);
    expect(pastedIds).toHaveLength(1);
    expect(next.children[2].component?.slots?.body).toHaveLength(1);
  });

  it('keeps each clone under its original parent, including component slots', () => {
    const root = tree();
    const slotted = root.children[1].component!.slots!.body[0];
    const { root: next, pastedIds } = pasteSubtrees(root, [slotted]);
    const slots = next.children[1].component!.slots!.body;
    expect(slots).toHaveLength(2);
    expect(slots[1].id).toBe(pastedIds[0]);
    expect(slots[1].props.label).toBe('s');
    expect(next.children[1].children).toHaveLength(0);
  });

  it('falls back to the root end when the source no longer exists', () => {
    const root = tree();
    const ghost: SceneNode = { id: 'ghost', type: 'test/box', name: 'G', props: {}, children: [] };
    const { root: next, pastedIds } = pasteSubtrees(root, [ghost]);
    expect(next.children.at(-1)?.id).toBe(pastedIds[0]);
  });
});

describe('rangeSelection', () => {
  const flat = ['a', 'b', 'c', 'd'];
  it('selects the inclusive range from the anchor', () => {
    expect(rangeSelection(flat, [], 'a', 'c', false)).toEqual(['a', 'b', 'c']);
    expect(rangeSelection(flat, [], 'c', 'a', false)).toEqual(['a', 'b', 'c']);
  });
  it('additively unions the range with the existing selection', () => {
    expect(rangeSelection(flat, ['d'], 'a', 'b', true)).toEqual(['a', 'b', 'd']);
  });
  it('falls back to the target when the anchor is not visible', () => {
    expect(rangeSelection(flat, [], 'missing', 'b', false)).toEqual(['b']);
  });
});

describe('BuilderDocument commands', () => {
  it('updates properties, renames and deletes immutably', () => {
    const doc = { ...createDocument(), root: tree() };
    const updated = updateProperty(doc, 'a', 'label', 'new');
    expect(findNode(updated.root, 'a')?.props.label).toBe('new');
    expect(findNode(doc.root, 'a')?.props.label).toBe('a');

    expect(findNode(renameNode(doc, 'a', 'Alpha').root, 'a')?.name).toBe('Alpha');

    const child: SceneNode = { id: 'new', type: 'test/box', name: 'New', props: {}, children: [] };
    const added = addChildNode(doc, 'a', child);
    expect(findNode(added.root, 'new')).toBeDefined();
    expect(findNode(doc.root, 'new')).toBeUndefined();

    expect(findNode(deleteNode(doc, 'a').root, 'a')).toBeUndefined();
    expect(deleteNode(doc, 'root').root).toBe(doc.root);
  });

  it('sets and clears breakpoint overrides at document level', () => {
    const doc = { ...createDocument(), root: tree() };
    const withOverride = updatePropertyOverride(doc, 'a', 'tablet', 'label', 'wide');
    expect(findNode(withOverride.root, 'a')?.overrides).toEqual({ tablet: { label: 'wide' } });
    expect(findNode(doc.root, 'a')?.overrides).toBeUndefined();

    const cleared = clearPropertyOverride(withOverride, 'a', 'tablet', 'label');
    expect(findNode(cleared.root, 'a')?.overrides).toBeUndefined();
    const clearedAll = clearPropertyOverride(withOverride, 'a', 'tablet');
    expect(findNode(clearedAll.root, 'a')?.overrides).toBeUndefined();
  });
});
