import { describe, expect, it } from 'vitest';
import { createNode } from '../core/document';
import { registerBuiltinNodes } from '../elements';
import { applyArrange, ARRANGE_ACTIONS } from './arrange';

registerBuiltinNodes();

describe('arrange commands', () => {
  it('aligns via auto margins', () => {
    const node = createNode('heading');
    expect(applyArrange(node, 'align-left').props).toMatchObject({
      'margin-left': '0px',
      'margin-right': 'auto',
    });
    expect(applyArrange(node, 'align-center-h').props).toMatchObject({
      'margin-left': 'auto',
      'margin-right': 'auto',
    });
    expect(applyArrange(node, 'align-bottom').props).toMatchObject({
      'margin-top': 'auto',
      'margin-bottom': '0px',
    });
  });

  it('expands, maximizes and arranges layouts', () => {
    const node = createNode('heading');
    expect(applyArrange(node, 'expand-horizontal').props).toMatchObject({
      'flex-grow': 1,
      width: '100%',
    });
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

  it('covers every command with a labelled icon action', () => {
    const commands = new Set(ARRANGE_ACTIONS.map((action) => action.command));
    expect(commands.size).toBe(ARRANGE_ACTIONS.length);
    for (const action of ARRANGE_ACTIONS) {
      expect(action.label).not.toBe('');
      expect(action.icon).not.toBe('');
    }
  });
});
