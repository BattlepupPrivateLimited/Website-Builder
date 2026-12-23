import { describe, expect, it } from 'vitest';
import type { NodeDef, PropertyDef } from './types';
import {
  blockedProperties,
  canonicalPropertyName,
  cssOverrideDeclarations,
  cssValueKind,
  cssValueOptions,
  declarationsForProperty,
  overridableDeclarations,
  parseCssOverrides,
} from './css-overrides';

function prop(name: string, css?: string): PropertyDef {
  return { name, label: name, type: 'string', default: '', ...(css ? { css } : {}) };
}

function def(properties: PropertyDef[], baseStyle?: Record<string, string>): NodeDef {
  return { type: 'test/controls', label: 'Controls', category: 'Test', tag: 'div', properties, baseStyle };
}

describe('canonicalPropertyName', () => {
  it('normalises case and camelCase but preserves custom-property spelling', () => {
    expect(canonicalPropertyName('COLOR')).toBe('color');
    expect(canonicalPropertyName('marginTop')).toBe('margin-top');
    expect(canonicalPropertyName('--brandColor')).toBe('--brandColor');
    expect(canonicalPropertyName('msTransform')).toBe('-ms-transform');
  });
});

describe('parseCssOverrides', () => {
  it('keeps valid entries in insertion order and skips malformed names/values', () => {
    const overrides = parseCssOverrides({
      'css:padding': ' 4px 12px ',
      'css:margin-top': '2px',
      'css:color': 42,
      'css:': 'red',
      'css:background': '   ',
      'css:width': '10px; color: red',
      'css:height': '10px { }',
      'css:--Brand': 'pink',
      'not-css': 'ignored',
      'css:opacity': false,
    });

    expect(overrides).toEqual([
      { property: 'padding', value: '4px 12px', key: 'css:padding' },
      { property: 'margin-top', value: '2px', key: 'css:margin-top' },
      { property: '--Brand', value: 'pink', key: 'css:--Brand' },
    ]);
  });
});

describe('cssOverrideDeclarations', () => {
  it('lets the last duplicate declaration win', () => {
    expect(
      cssOverrideDeclarations({
        'css:margin-top': '1px',
        'css:marginTop': '2px',
      }),
    ).toEqual({ 'margin-top': '2px' });
  });
});

describe('blockedProperties', () => {
  const controls = def([
    prop('padding', 'padding'),
    prop('width', 'width'),
    prop('anchor'),
    prop('translate-x'),
  ]);

  it('returns an empty map when there are no overrides', () => {
    expect(blockedProperties(controls, { padding: '4px' }).size).toBe(0);
  });

  it('blocks only the abstractions that write the pinned declaration', () => {
    const blocked = blockedProperties(controls, { 'css:padding': '4px' });
    expect([...blocked.keys()]).toEqual(['padding']);
    expect(blocked.get('padding')?.property).toBe('padding');
  });

  it('blocks the anchor when an inset edge is pinned', () => {
    const blocked = blockedProperties(controls, { 'css:top': '0px' });
    expect([...blocked.keys()]).toEqual(['anchor']);
    expect(blocked.get('anchor')?.key).toBe('css:top');
  });

  it('blocks transform-consuming abstractions when transform is pinned', () => {
    const blocked = blockedProperties(controls, { 'css:transform': 'rotate(45deg)' });
    expect(blocked.has('translate-x')).toBe(true);
    expect(blocked.get('translate-x')?.key).toBe('css:transform');
    expect(blocked.has('padding')).toBe(false);
  });
});

describe('declarationsForProperty', () => {
  it('maps a direct css property', () => {
    expect(declarationsForProperty(prop('color', 'color'))).toEqual(['color']);
  });

  it('expands anchor to every declaration it writes', () => {
    expect(declarationsForProperty(prop('anchor'))).toEqual([
      'position',
      'top',
      'right',
      'bottom',
      'left',
      'transform',
    ]);
  });

  it('expands mask-shape to the mask declarations including the webkit prefix', () => {
    const declarations = declarationsForProperty(prop('mask-shape'));
    expect(declarations).toContain('mask-image');
    expect(declarations).toContain('-webkit-mask-image');
  });
});

describe('overridableDeclarations', () => {
  it('collects def property css names and baseStyle names, sorted and unique', () => {
    const controls = def(
      [prop('padding', 'padding'), prop('color', 'color'), prop('anchor')],
      { marginTop: '4px', color: 'red' },
    );
    expect(overridableDeclarations(controls)).toEqual([
      'bottom',
      'color',
      'left',
      'margin-top',
      'padding',
      'position',
      'right',
      'top',
      'transform',
    ]);
  });
});

describe('cssValueKind / cssValueOptions', () => {
  it('picks the editor widget family for a declaration', () => {
    expect(cssValueKind('background-color')).toBe('color');
    expect(cssValueKind('padding')).toBe('length');
    expect(cssValueKind('opacity')).toBe('number');
    expect(cssValueKind('display')).toBe('keyword');
  });

  it('suggests keywords for keyword-valued declarations', () => {
    expect(cssValueOptions('display')).toContain('flex');
    expect(cssValueOptions('padding')).toEqual([]);
  });
});
