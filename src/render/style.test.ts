import { describe, expect, it } from 'vitest';
import { tokenRef } from '../core/tokens';
import { exportedProp } from '../core/properties';
import type { NodeDef, SceneNode } from '../core/types';
import { resolveAttributes, resolveContent, resolveStyle } from './style';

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

  it('omits false boolean attributes and emits true ones bare', () => {
    const boolDef: NodeDef = {
      type: 'test/input',
      label: 'Input',
      category: 'Test',
      tag: 'input',
      properties: [
        exportedProp({ name: 'required', label: 'Required', type: 'boolean', default: false, attr: 'required' }),
        exportedProp({ name: 'disabled', label: 'Disabled', type: 'boolean', default: false, attr: 'disabled' }),
        exportedProp({ name: 'name', label: 'Name', type: 'string', default: '', attr: 'name' }),
      ],
    };
    const boolNode = (props: SceneNode['props']): SceneNode => ({
      id: 'n',
      type: 'test/input',
      name: 'N',
      props,
      children: [],
    });
    expect(resolveAttributes(boolDef, boolNode({ required: false, disabled: true, name: 'email' }))).toEqual({
      disabled: '',
      name: 'email',
    });
    expect(resolveAttributes(boolDef, boolNode({ required: true, disabled: false, name: '' }))).toEqual({
      required: '',
    });
  });

  it('never renders token content as [object Object]', () => {
    expect(resolveContent(def, node({ text: tokenRef('copy/greeting') }))).toBe('var(--copy-greeting)');
    expect(resolveContent(def, node({ text: 'Hello' }))).toBe('Hello');
  });
});
