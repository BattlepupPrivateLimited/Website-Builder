import { describe, expect, it } from 'vitest';
import { tokenRef } from '../core/tokens';
import { exportedProp } from '../core/properties';
import type { NodeDef, SceneNode } from '../core/types';
import { clearOverride, resolveEffectiveProps, setOverride } from '../core/breakpoints';
import { DEFAULT_BREAKPOINTS } from '../core/breakpoints';
import { parseDocument, serializeDocument } from '../core/serialize';
import { canonicalPropertyName, parseCustomCss, resolveAttributes, resolveContent, resolveStyle } from './style';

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

  it('parses custom CSS declarations and skips malformed segments', () => {
    expect(
      parseCustomCss(
        'color: red; margin-top: 4px; bogus; : nope; width:; --brand: pink; background: url(http://x/y.png); opacity: 0.5 !IMPORTANT',
      ),
    ).toEqual({
      color: 'red',
      'margin-top': '4px',
      '--brand': 'pink',
      background: 'url(http://x/y.png)',
      opacity: '0.5',
    });
    expect(parseCustomCss('color: red { } ; 1bad: x; -webkit-transform: none')).toEqual({
      '-webkit-transform': 'none',
    });
    expect(parseCustomCss('')).toEqual({});
  });

  it('keeps semicolons inside quotes and parentheses, and strips comments', () => {
    expect(
      parseCustomCss('/* note */ background: url(data:image/svg+xml;base64,AAA); content: ";"; margin: 0 ! important; --_accent: blue'),
    ).toEqual({
      background: 'url(data:image/svg+xml;base64,AAA)',
      content: '";"',
      margin: '0',
      '--_accent': 'blue',
    });
  });

  it('canonicalises property names but preserves custom-property spelling', () => {
    expect(canonicalPropertyName('COLOR')).toBe('color');
    expect(canonicalPropertyName('marginTop')).toBe('margin-top');
    expect(canonicalPropertyName('-ms-transform')).toBe('-ms-transform');
    expect(canonicalPropertyName('msTransform')).toBe('-ms-transform');
    expect(canonicalPropertyName('--brandColor')).toBe('--brandColor');
    expect(parseCustomCss('COLOR: red; marginTop: 4px; --brandColor: pink')).toEqual({
      color: 'red',
      'margin-top': '4px',
      '--brandColor': 'pink',
    });
  });

  it('applies custom CSS after PropertyDef resolution so raw declarations win', () => {
    const colorDef: NodeDef = {
      type: 'test/box',
      label: 'Box',
      category: 'Test',
      tag: 'div',
      properties: [
        exportedProp({ name: 'color', label: 'Color', type: 'color', default: '#000000', css: 'color' }),
      ],
    };
    const box = (props: SceneNode['props']): SceneNode => ({
      id: 'n',
      type: 'test/box',
      name: 'N',
      props,
      children: [],
    });
    expect(resolveStyle(colorDef, box({ color: 'blue', 'custom-css': 'color: red; margin-top: 4px' }))).toEqual({
      color: 'red',
      'margin-top': '4px',
    });
    // Works even when the def never declared the property (intentional:
    // imported/hand-authored docs keep their raw CSS), and ignores non-strings.
    expect(resolveStyle(colorDef, box({ color: 'blue', 'custom-css': '' }))).toEqual({ color: 'blue' });
    expect(resolveStyle(colorDef, box({ color: 'blue' }))).toEqual({ color: 'blue' });
    expect(resolveStyle(colorDef, box({ color: 'blue', 'custom-css': 42 }))).toEqual({ color: 'blue' });
    expect(resolveStyle(colorDef, box({ color: 'blue', 'custom-css': tokenRef('css/raw') }))).toEqual({
      color: 'blue',
    });
    const bareDef: NodeDef = { type: 'test/bare', label: 'Bare', category: 'Test', tag: 'div', properties: [] };
    expect(resolveStyle(bareDef, box({ 'custom-css': 'opacity: 0.5' }))).toEqual({ opacity: '0.5' });
  });

  it('lets custom CSS win over camelCase baseStyle and PropertyDef declarations alike', () => {
    const stackDef: NodeDef = {
      type: 'test/stack',
      label: 'Stack',
      category: 'Test',
      tag: 'div',
      baseStyle: { flexDirection: 'column' },
      properties: [
        exportedProp({ name: 'direction', label: 'Direction', type: 'string', default: 'row', css: 'flex-direction' }),
      ],
    };
    const stack: SceneNode = {
      id: 'n',
      type: 'test/stack',
      name: 'N',
      props: { direction: 'row', 'custom-css': 'flexDirection: row-reverse' },
      children: [],
    };
    expect(resolveStyle(stackDef, stack)).toEqual({ 'flex-direction': 'row-reverse' });
  });

  it('flows through breakpoint overrides and serialization like any string prop', () => {
    const base: SceneNode = {
      id: 'n',
      type: 'test/box',
      name: 'N',
      props: { color: 'blue', 'custom-css': 'margin-top: 1px' },
      children: [],
    };
    const overridden = setOverride(base, 'tablet', 'custom-css', 'margin-top: 9px');
    expect(resolveEffectiveProps(overridden, DEFAULT_BREAKPOINTS, 'tablet')['custom-css']).toBe('margin-top: 9px');
    expect(resolveEffectiveProps(overridden, DEFAULT_BREAKPOINTS, null)['custom-css']).toBe('margin-top: 1px');
    const cleared = clearOverride(overridden, 'tablet', 'custom-css');
    expect(resolveEffectiveProps(cleared, DEFAULT_BREAKPOINTS, 'tablet')['custom-css']).toBe('margin-top: 1px');

    const doc = { version: 1 as const, name: 'T', root: overridden, updatedAt: 'now' };
    const roundTripped = parseDocument(serializeDocument(doc));
    expect(roundTripped.root.props['custom-css']).toBe('margin-top: 1px');
    expect(roundTripped.root.overrides?.tablet?.['custom-css']).toBe('margin-top: 9px');
  });

  it('never renders token content as [object Object]', () => {
    expect(resolveContent(def, node({ text: tokenRef('copy/greeting') }))).toBe('var(--copy-greeting)');
    expect(resolveContent(def, node({ text: 'Hello' }))).toBe('Hello');
  });

  it('supports min/max size props and per-edge anchor offsets', () => {
    const sizingDef: NodeDef = {
      type: 'test/sized',
      label: 'Sized',
      category: 'Test',
      tag: 'div',
      properties: [
        exportedProp({ name: 'min-width', label: 'Min Width', type: 'string', default: '', css: 'min-width' }),
        exportedProp({ name: 'max-width', label: 'Max Width', type: 'string', default: '', css: 'max-width' }),
        exportedProp({ name: 'min-height', label: 'Min Height', type: 'string', default: '', css: 'min-height' }),
        exportedProp({ name: 'max-height', label: 'Max Height', type: 'string', default: '', css: 'max-height' }),
        exportedProp({ name: 'anchor', label: 'Anchor', type: 'enum', default: '' }),
        exportedProp({ name: 'offset-x', label: 'Offset X', type: 'string', default: '0px' }),
        exportedProp({ name: 'offset-y', label: 'Offset Y', type: 'string', default: '0px' }),
        exportedProp({ name: 'offset-left', label: 'Offset Left', type: 'string', default: '' }),
        exportedProp({ name: 'offset-right', label: 'Offset Right', type: 'string', default: '' }),
        exportedProp({ name: 'offset-top', label: 'Offset Top', type: 'string', default: '' }),
        exportedProp({ name: 'offset-bottom', label: 'Offset Bottom', type: 'string', default: '' }),
        exportedProp({ name: 'top', label: 'Top', type: 'string', default: '', css: 'top' }),
        exportedProp({ name: 'right', label: 'Right', type: 'string', default: '', css: 'right' }),
        exportedProp({ name: 'bottom', label: 'Bottom', type: 'string', default: '', css: 'bottom' }),
        exportedProp({ name: 'left', label: 'Left', type: 'string', default: '', css: 'left' }),
      ],
    };
    expect(
      resolveStyle(
        sizingDef,
        node({ 'min-width': '120px', 'max-width': '480px', 'min-height': '40px', 'max-height': '90vh' }),
      ),
    ).toEqual({
      'min-width': '120px',
      'max-width': '480px',
      'min-height': '40px',
      'max-height': '90vh',
    });
    // Per-edge offsets override the shared X/Y offset on pinned edges only.
    expect(
      resolveStyle(
        sizingDef,
        node({
          anchor: 'stretch',
          'offset-x': '4px',
          'offset-y': '8px',
          'offset-left': '12px',
          'offset-right': '20px',
          'offset-top': '2px',
          'offset-bottom': '16px',
        }),
      ),
    ).toEqual({
      position: 'absolute',
      top: '2px',
      right: '20px',
      bottom: '16px',
      left: '12px',
    });
    expect(
      resolveStyle(sizingDef, node({ anchor: 'top-left', 'offset-x': '4px', 'offset-y': '8px', 'offset-left': '12px' })),
    ).toEqual({
      position: 'absolute',
      top: '8px',
      left: '12px',
    });
  });
});

describe('typed CSS overrides in rendering', () => {
  const colorDef: NodeDef = {
    type: 'test/color-box',
    label: 'Color Box',
    category: 'Test',
    tag: 'div',
    baseStyle: { color: 'black' },
    properties: [
      exportedProp({ name: 'color', label: 'Color', type: 'color', default: '#000000', css: 'color' }),
    ],
  };

  it('lets a css:color override win over a color PropertyDef and baseStyle', () => {
    // The PropertyDef already wins over baseStyle; the override wins over both.
    expect(resolveStyle(colorDef, node({ color: 'blue' }))).toEqual({ color: 'blue' });
    expect(resolveStyle(colorDef, node({ color: 'blue', 'css:color': 'red' }))).toEqual({ color: 'red' });
  });

  it('applies an override even when the def declares no matching property', () => {
    const bareDef: NodeDef = { type: 'test/bare', label: 'Bare', category: 'Test', tag: 'div', properties: [] };
    expect(resolveStyle(bareDef, node({ 'css:opacity': '0.5' }))).toEqual({ opacity: '0.5' });
  });

  it('keeps invalid override values inert', () => {
    expect(resolveStyle(colorDef, node({ color: 'blue', 'css:color': 'red; background: pink' }))).toEqual({
      color: 'blue',
    });
    expect(resolveStyle(colorDef, node({ color: 'blue', 'css:color': '' }))).toEqual({ color: 'blue' });
    expect(resolveStyle(colorDef, node({ color: 'blue', 'css:': 'red' }))).toEqual({ color: 'blue' });
  });

  it('resolves a breakpoint override of css:padding and wins at that breakpoint', () => {
    const paddingDef: NodeDef = { type: 'test/padded', label: 'Padded', category: 'Test', tag: 'div', properties: [] };
    const overridden = setOverride(node({ 'css:padding': '4px' }), 'tablet', 'css:padding', '12px');

    const atBase = resolveEffectiveProps(overridden, DEFAULT_BREAKPOINTS, null);
    const atTablet = resolveEffectiveProps(overridden, DEFAULT_BREAKPOINTS, 'tablet');

    expect(resolveStyle(paddingDef, overridden, atBase)).toEqual({ padding: '4px' });
    expect(resolveStyle(paddingDef, overridden, atTablet)).toEqual({ padding: '12px' });
    // A cleared override falls back to the base value.
    const cleared = clearOverride(overridden, 'tablet', 'css:padding');
    expect(resolveStyle(paddingDef, cleared, resolveEffectiveProps(cleared, DEFAULT_BREAKPOINTS, 'tablet'))).toEqual({
      padding: '4px',
    });
  });

  it('round-trips a css:box-shadow prop and its breakpoint override', () => {
    const overridden = setOverride(
      node({ 'css:box-shadow': '0 1px 2px red' }),
      'tablet',
      'css:box-shadow',
      '0 2px 4px blue',
    );
    const doc = { version: 1 as const, name: 'T', root: overridden, updatedAt: 'now' };
    const roundTripped = parseDocument(serializeDocument(doc));
    expect(roundTripped.root.props['css:box-shadow']).toBe('0 1px 2px red');
    expect(roundTripped.root.overrides?.tablet?.['css:box-shadow']).toBe('0 2px 4px blue');
  });
});
