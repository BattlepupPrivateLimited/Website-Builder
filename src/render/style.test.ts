import { describe, expect, it } from 'vitest';
import { tokenRef } from '../core/tokens';
import { exportedProp } from '../core/properties';
import type { NodeDef, SceneNode } from '../core/types';
import { resolveContent, resolveStyle } from './style';

const def: NodeDef = {
  type: 'test/grid',
  label: 'Grid',
  category: 'Test',
  tag: 'div',
  properties: [
    exportedProp({
      name: 'columns',
      label: 'Columns',
      type: 'number',
      default: 2,
      css: 'grid-template-columns',
      format: (value) => `repeat(${Number(value)}, minmax(0, 1fr))`,
    }),
    exportedProp({ name: 'text', label: 'Text', type: 'string', default: '', content: true }),
  ],
};

function node(props: SceneNode['props']): SceneNode {
  return { id: 'n', type: 'test/grid', name: 'N', props, children: [] };
}

describe('token-valued properties in rendering', () => {
  it('formats token refs as var(--…) even when the property has a format fn', () => {
    expect(resolveStyle(def, node({ columns: tokenRef('cols/main') }))).toEqual({
      'grid-template-columns': 'var(--cols-main)',
    });
    expect(resolveStyle(def, node({ columns: 3 }))).toEqual({
      'grid-template-columns': 'repeat(3, minmax(0, 1fr))',
    });
  });

  it('never renders token content as [object Object]', () => {
    expect(resolveContent(def, node({ text: tokenRef('copy/greeting') }))).toBe('var(--copy-greeting)');
    expect(resolveContent(def, node({ text: 'Hello' }))).toBe('Hello');
  });
});
