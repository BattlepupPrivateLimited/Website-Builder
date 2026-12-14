// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import {
  cloneWithNewIds,
  createNode,
  findNode,
  groupSelection,
  indentNode,
  moveNodes,
  outdentNode,
  resolveDropTarget,
  setCollapsedSubtree,
  swapWithSibling,
  ungroupNode,
} from './document';
import type { SceneNode } from './types';

registerBuiltinNodes();

function named(type: string, name: string, children: SceneNode[] = []): SceneNode {
  return { ...createNode(type, { name }), children };
}

function fixture() {
  const a = named('stack', 'A');
  const b = named('stack', 'B');
  const c = named('stack', 'C');
  const root = named('page', 'Page', [a, b, c]);
  return { root, a, b, c };
}

describe('drop target resolution (Req 11-13)', () => {
  it('resolves before/after/inside', () => {
    const { root, b } = fixture();
    expect(resolveDropTarget(root, b.id, 'before')).toMatchObject({ parentId: root.id, index: 1 });
    expect(resolveDropTarget(root, b.id, 'after')).toMatchObject({ parentId: root.id, index: 2 });
    expect(resolveDropTarget(root, b.id, 'inside')).toMatchObject({
      parentId: b.id,
      index: 0,
    });
  });
});

describe('moveNodes multi-select (Req 12)', () => {
  it('moves a set, preserving order, to a new parent', () => {
    const { root, a, c } = fixture();
    const inner = named('stack', 'Inner');
    const withInner = { ...root, children: [...root.children, inner] };
    const next = moveNodes(withInner, [c.id, a.id], inner.id, 0);
    expect(findNode(next, inner.id)?.children.map((n) => n.name)).toEqual(['A', 'C']);
    expect(findNode(next, root.id)?.children.map((n) => n.name)).toEqual(['B', 'Inner']);
  });

  it('adjusts the index when moving within the same list past removed siblings', () => {
    const { root, a } = fixture();
    const next = moveNodes(root, [a.id], root.id, 3);
    expect(findNode(next, root.id)?.children.map((n) => n.name)).toEqual(['B', 'C', 'A']);
  });
});

describe('reorder ops (Req 32)', () => {
  it('swaps with siblings', () => {
    const { root, b } = fixture();
    const up = swapWithSibling(root, b.id, -1);
    expect(findNode(up, root.id)?.children.map((n) => n.name)).toEqual(['B', 'A', 'C']);
    const down = swapWithSibling(root, b.id, 1);
    expect(findNode(down, root.id)?.children.map((n) => n.name)).toEqual(['A', 'C', 'B']);
  });

  it('indents into the previous sibling and outdents back after the parent', () => {
    const { root, b, a } = fixture();
    const indented = indentNode(root, b.id);
    expect(findNode(indented, a.id)?.children.map((n) => n.name)).toEqual(['B']);
    const outdented = outdentNode(indented, b.id);
    expect(findNode(outdented, root.id)?.children.map((n) => n.name)).toEqual(['A', 'B', 'C']);
  });
});

describe('group/ungroup (Req 34)', () => {
  it('wraps the selection in a Stack at the first position', () => {
    const { root, a, b } = fixture();
    const { root: next, wrapperId } = groupSelection(root, [b.id, a.id]);
    expect(wrapperId).toBeTruthy();
    const wrapper = findNode(next, wrapperId as string);
    expect(wrapper?.type).toBe('stack');
    expect(wrapper?.children.map((n) => n.name)).toEqual(['A', 'B']);
    expect(findNode(next, root.id)?.children.map((n) => n.name)).toEqual(['Group', 'C']);
  });

  it('ungroups by splicing children back in place', () => {
    const { root, a, b } = fixture();
    const { root: grouped, wrapperId } = groupSelection(root, [a.id, b.id]);
    const next = ungroupNode(grouped, wrapperId as string);
    expect(findNode(next, root.id)?.children.map((n) => n.name)).toEqual(['A', 'B', 'C']);
  });
});

describe('expand/collapse all (Req 33)', () => {
  it('sets collapsed on every parent', () => {
    const { root } = fixture();
    const collapsedRoot = setCollapsedSubtree(root, true);
    expect(findNode(collapsedRoot, root.id)?.editor?.collapsed).toBe(true);
    const expandedRoot = setCollapsedSubtree(collapsedRoot, false);
    expect(findNode(expandedRoot, root.id)?.editor?.collapsed).toBe(false);
  });
});

describe('clone action remapping (Req 16 rename-safe targets)', () => {
  it('remaps targets inside the cloned subtree to fresh ids', () => {
    const target = named('paragraph', 'Target');
    const button = {
      ...named('button', 'Open'),
      actions: [{ id: 'a1', trigger: 'click' as const, kind: 'toggle' as const, targetId: target.id }],
    };
    const wrapper = { ...named('stack', 'Wrap'), children: [button, target] };
    const clone = cloneWithNewIds(wrapper);
    const clonedButton = clone.children[0];
    const clonedTarget = clone.children[1];
    expect(clonedButton.actions?.[0].targetId).toBe(clonedTarget.id);
    expect(clonedTarget.id).not.toBe(target.id);
  });
});
