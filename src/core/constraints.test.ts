// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import {
  canBeChildOf,
  findConstraintViolations,
  parentViolation,
} from './constraints';
import {
  createNode,
  findNode,
  insertNode,
  moveNode,
  pasteSubtrees,
} from './document';

registerBuiltinNodes();

function pageWith(...children: ReturnType<typeof createNode>[]) {
  const page = createNode('page');
  return { ...page, children };
}

describe('hybrid nesting constraints (SPEC-0005 Req 8/9)', () => {
  it('blocks li outside lists with a clear message', () => {
    const stack = createNode('stack');
    expect(parentViolation(stack, 'list-item')).toContain('List Item must be placed inside');
    expect(canBeChildOf(createNode('unordered-list'), 'list-item')).toBe(true);
    expect(canBeChildOf(createNode('ordered-list'), 'list-item')).toBe(true);
  });

  it('blocks table parts, options and figcaption outside their contexts', () => {
    expect(canBeChildOf(pageWith(), 'table-cell')).toBe(false);
    expect(canBeChildOf(createNode('table-row'), 'table-cell')).toBe(true);
    expect(canBeChildOf(createNode('table'), 'table-row')).toBe(true);
    expect(canBeChildOf(createNode('table'), 'table-cell')).toBe(false);
    expect(canBeChildOf(createNode('stack'), 'option')).toBe(false);
    expect(canBeChildOf(createNode('select'), 'option')).toBe(true);
    expect(canBeChildOf(createNode('stack'), 'figcaption')).toBe(false);
    expect(canBeChildOf(createNode('figure'), 'figcaption')).toBe(true);
  });

  it('lets everything else nest freely, including inside text nodes', () => {
    const heading = createNode('heading');
    expect(canBeChildOf(heading, 'span')).toBe(true);
    expect(canBeChildOf(createNode('button'), 'span')).toBe(true);
    expect(canBeChildOf(createNode('stack'), 'heading')).toBe(true);
  });

  it('blocks children under void elements', () => {
    expect(parentViolation(createNode('image'), 'span')).toContain('cannot contain children');
    expect(parentViolation(createNode('input'), 'span')).toContain('cannot contain children');
  });

  it('insertNode throws on a new violation and adds nothing', () => {
    const root = pageWith(createNode('stack'));
    const stack = root.children[0];
    expect(() => insertNode(root, stack.id, createNode('list-item'))).toThrow(/List Item/);
    expect(findNode(root, stack.id)?.children).toHaveLength(0);
  });

  it('moveNode throws when the destination would violate a rule', () => {
    const list = { ...createNode('unordered-list'), children: [createNode('list-item')] };
    const stack = createNode('stack');
    const root = pageWith(list, stack);
    const item = list.children[0];
    expect(() => moveNode(root, item.id, stack.id, 0)).toThrow(/List Item/);
  });

  it('grandfathers existing violations: reported, never rewritten on load-shaped trees', () => {
    const stack = { ...createNode('stack'), children: [createNode('list-item')] };
    const root = pageWith(stack);
    const violations = findConstraintViolations(root);
    expect(violations).toHaveLength(1);
    expect(violations[0].nodeId).toBe(stack.children[0].id);
    expect(violations[0].message).toContain('List Item');
  });

  it('paste skips a clone that would recreate a violation, with a message', () => {
    const badStack = { ...createNode('stack'), children: [createNode('list-item')] };
    const root = pageWith(badStack);
    const { pastedIds, skipped } = pasteSubtrees(root, [badStack.children[0]]);
    expect(pastedIds).toHaveLength(0);
    expect(skipped[0]).toContain('List Item');
  });

  it('blocks block children inside phrasing containers (p/headings) but allows phrasing runs', () => {
    const paragraph = createNode('paragraph');
    expect(parentViolation(paragraph, 'paragraph')).toContain('phrasing');
    expect(parentViolation(paragraph, 'stack')).toContain('phrasing');
    expect(parentViolation(createNode('heading'), 'heading')).toContain('phrasing');
    expect(canBeChildOf(paragraph, 'span')).toBe(true);
    expect(canBeChildOf(paragraph, 'strong')).toBe(true);
    expect(canBeChildOf(paragraph, 'link')).toBe(true);
    expect(canBeChildOf(createNode('stack'), 'paragraph')).toBe(true);
  });

  it('insertNode throws for a block child under a paragraph; grandfathered nesting only warns', () => {
    const paragraph = { ...createNode('paragraph'), children: [createNode('paragraph')] };
    const root = pageWith(paragraph);
    expect(findConstraintViolations(root).map((v) => v.message).join(' ')).toContain('phrasing');
    expect(() => insertNode(root, paragraph.id, createNode('stack'))).toThrow(/phrasing/);
    const inserted = insertNode(root, paragraph.id, createNode('strong'));
    expect(findNode(inserted, paragraph.id)?.children).toHaveLength(2);
  });
});
