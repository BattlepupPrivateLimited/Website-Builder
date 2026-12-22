import { describe, expect, it } from 'vitest';
import { createNode } from '../core/document';
import { registerBuiltinNodes } from '../elements';
import { applyArrange, applyArrangeScoped } from './arrange';
import { ARRANGE_ACTIONS } from './arrange-catalog';
import { isPositionedNode, shiftPositionProps, stackOrderSwap } from './arrange-position';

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

  it('fills, expands and shrink-wraps with ordinary flex props (sizing chips)', () => {
    const node = createNode('heading');
    expect(applyArrange(node, 'size-fill').props).toMatchObject({
      'flex-grow': 1,
      'flex-shrink': 1,
      'flex-basis': '0%',
      'align-self': 'stretch',
    });
    expect(applyArrange(node, 'size-expand').props).toMatchObject({
      'flex-grow': 1,
      'flex-basis': 'auto',
    });
    expect(applyArrange(node, 'size-shrink-wrap').props).toMatchObject({
      'flex-grow': 0,
      'flex-shrink': 0,
      'flex-basis': 'auto',
    });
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

  it('shifts pinned edges through per-edge offsets and signs right/bottom (R15)', () => {
    // Left/top pinned: positive offsets move right/down; explicit edge offset wins.
    expect(
      shiftPositionProps({ anchor: 'top-left', 'offset-x': '4px', 'offset-y': '8px' }, 10, -6),
    ).toEqual({ 'offset-x': '14px', 'offset-y': '2px' });
    expect(
      shiftPositionProps({ anchor: 'top-left', 'offset-x': '4px', 'offset-left': '20px' }, 10, 0),
    ).toEqual({ 'offset-left': '30px' });
    // Right/bottom pinned: moving right/down decreases the edge distance.
    expect(
      shiftPositionProps({ anchor: 'bottom-right', 'offset-x': '4px', 'offset-y': '8px' }, 10, 6),
    ).toEqual({ 'offset-x': '-6px', 'offset-y': '2px' });
    expect(
      shiftPositionProps({ anchor: 'bottom-right', 'offset-right': '20px', 'offset-bottom': '30px' }, 10, 6),
    ).toEqual({ 'offset-right': '10px', 'offset-bottom': '24px' });
    // Center anchors translate from offset-x/y.
    expect(shiftPositionProps({ anchor: 'center', 'offset-x': '0px', 'offset-y': '0px' }, 8, 8)).toEqual({
      'offset-x': '8px',
      'offset-y': '8px',
    });
    // Stretch preserves size by writing both edges explicitly.
    expect(shiftPositionProps({ anchor: 'stretch' }, 8, -8)).toEqual({
      'offset-left': '8px',
      'offset-right': '-8px',
      'offset-top': '-8px',
      'offset-bottom': '8px',
    });
    // Unanchored absolute nodes fall back to left/top px.
    expect(shiftPositionProps({ position: 'absolute', left: '10px', top: '20px' }, 4, 4)).toEqual({
      left: '14px',
      top: '24px',
    });
    expect(shiftPositionProps({ position: 'absolute' }, 4, 4)).toBeNull();
  });

  it('writes arrange changes as breakpoint overrides when scoped (R14)', () => {
    const breakpoints = [{ id: 'mobile', name: 'Mobile', width: 390, enabled: true }];
    const node = createNode('heading');
    const scoped = applyArrangeScoped(node, 'size-fill', {}, 'mobile', breakpoints);
    expect(scoped.props).toEqual(node.props);
    expect(scoped.overrides?.mobile).toMatchObject({
      'flex-grow': 1,
      'flex-basis': '0%',
      'align-self': 'stretch',
    });
    // Base scope still writes ordinary props.
    expect(applyArrangeScoped(node, 'size-expand', {}, null, breakpoints).props['flex-grow']).toBe(1);
  });

  it('swaps stack order and breaks ties so the change is never a no-op', () => {
    expect(stackOrderSwap(1, 4, 'forward')).toEqual([4, 1]);
    expect(stackOrderSwap(4, 1, 'backward')).toEqual([1, 4]);
    // Equal z-index: forward must land above the neighbour, backward below.
    expect(stackOrderSwap(0, 0, 'forward')).toEqual([1, 0]);
    expect(stackOrderSwap(0, 0, 'backward')).toEqual([-1, 0]);
  });
});
