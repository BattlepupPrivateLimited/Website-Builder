import { describe, expect, it } from 'vitest';
import { createNode } from '../core/document';
import { registerBuiltinNodes } from '../elements';
import {
  applyArrange,
  ARRANGE_ACTIONS,
  isPositionedNode,
  stackOrderSwap,
} from './arrange';

registerBuiltinNodes();

describe('arrange commands', () => {
  it('aligns to any 3×3 cell with a full set of auto margins', () => {
    const node = createNode('heading');
    expect(applyArrange(node, 'align-top-left').props).toMatchObject({
      'margin-top': '0px',
      'margin-bottom': 'auto',
      'margin-left': '0px',
      'margin-right': 'auto',
    });
    expect(applyArrange(node, 'align-middle-center').props).toMatchObject({
      'margin-top': 'auto',
      'margin-bottom': 'auto',
      'margin-left': 'auto',
      'margin-right': 'auto',
    });
    expect(applyArrange(node, 'align-bottom-right').props).toMatchObject({
      'margin-top': 'auto',
      'margin-bottom': '0px',
      'margin-left': 'auto',
      'margin-right': '0px',
    });
  });

  it('clears flex-grow so alignment is visible along a flex main axis', () => {
    const column = createNode('stack'); // flex column
    const node = { ...createNode('heading'), props: { 'flex-grow': 1 } };
    expect(applyArrange(node, 'align-bottom-center', { parent: column }).props['flex-grow']).toBe(0);
  });

  it('expands along the parent main axis and stretches on the cross axis', () => {
    const node = createNode('heading');
    const column = createNode('stack'); // flex column
    expect(applyArrange(node, 'expand-vertical', { parent: column }).props['flex-grow']).toBe(1);
    expect(applyArrange(node, 'expand-horizontal', { parent: column }).props['align-self']).toBe(
      'stretch',
    );

    const row = { ...createNode('stack'), props: { direction: 'row' } };
    expect(applyArrange(node, 'expand-horizontal', { parent: row }).props['flex-grow']).toBe(1);
    expect(applyArrange(node, 'expand-vertical', { parent: row }).props['align-self']).toBe(
      'stretch',
    );

    const grid = { ...createNode('stack'), props: { display: 'grid' } };
    expect(applyArrange(node, 'expand-vertical', { parent: grid }).props['align-self']).toBe(
      'stretch',
    );
    expect(applyArrange(node, 'expand-horizontal', { parent: grid }).props['justify-self']).toBe(
      'stretch',
    );
  });

  it('fills the viewport when expanding the root', () => {
    const body = createNode('page');
    expect(applyArrange(body, 'expand-vertical', { isRoot: true }).props['min-height']).toBe(
      '100vh',
    );
    expect(applyArrange(body, 'maximize-vertical', { isRoot: true }).props['min-height']).toBe(
      '100vh',
    );
  });

  it('maximizes and arranges layouts', () => {
    const node = createNode('heading');
    expect(applyArrange(node, 'maximize-horizontal').props.width).toBe('100%');
    expect(applyArrange(node, 'maximize-vertical').props.height).toBe('100%');
    expect(applyArrange(node, 'layout-flex-row').props).toMatchObject({
      display: 'flex',
      direction: 'row',
    });
    expect(applyArrange(node, 'layout-grid').props).toMatchObject({
      display: 'grid',
      'grid-template-columns': 'repeat(2, minmax(0, 1fr))',
    });
    expect(applyArrange(node, 'layout-flow').props.display).toBe('block');
  });

  it('is a no-op when the command changes nothing', () => {
    const node = createNode('heading');
    const once = applyArrange(node, 'layout-flex-row');
    expect(applyArrange(once, 'layout-flex-row')).toBe(once);
  });

  it('covers every command with a labelled action', () => {
    const commands = new Set(ARRANGE_ACTIONS.map((action) => action.command));
    expect(commands.size).toBe(ARRANGE_ACTIONS.length);
    for (const action of ARRANGE_ACTIONS) {
      expect(action.label).not.toBe('');
      if (action.group === 'align') expect(action.cell).toBeTruthy();
      else expect(action.icon).toBeTruthy();
    }
  });

  it('treats anchored or absolute nodes as positioned, including overrides', () => {
    const node = createNode('heading');
    expect(isPositionedNode(node)).toBe(false);
    expect(isPositionedNode(node, { anchor: 'center' })).toBe(true);
    expect(isPositionedNode(node, { position: 'absolute' })).toBe(true);
    expect(isPositionedNode(node, { position: 'relative' })).toBe(false);
  });

  it('swaps stack order and breaks ties so the change is never a no-op', () => {
    expect(stackOrderSwap(1, 4, 'forward')).toEqual([4, 1]);
    expect(stackOrderSwap(4, 1, 'backward')).toEqual([1, 4]);
    // Equal z-index: forward must land above the neighbour, backward below.
    expect(stackOrderSwap(0, 0, 'forward')).toEqual([1, 0]);
    expect(stackOrderSwap(0, 0, 'backward')).toEqual([-1, 0]);
  });
});
