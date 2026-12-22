import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BREAKPOINTS,
  clearOverride,
  effectivePropsByNodeId,
  overrideCounts,
  pruneBreakpointOverrides,
  removeBreakpoint,
  resolveEffectiveProps,
  resolveProperty,
  setBreakpointEnabled,
  totalOverrideCount,
  setOverride,
  sortBreakpoints,
  upsertBreakpoint,
} from './breakpoints';
import type { PropertyValue, SceneNode } from './types';

function node(props: Record<string, PropertyValue>, overrides?: SceneNode['overrides']): SceneNode {
  return { id: 'n1', type: 'heading', name: 'Heading', props, children: [], ...(overrides ? { overrides } : {}) };
}

const bps = DEFAULT_BREAKPOINTS;

describe('breakpoint presets and ordering', () => {
  it('defaults to the documented presets, enabled and ascending', () => {
    expect(bps.map((b) => b.width)).toEqual([375, 768, 1280, 1536]);
    expect(bps.every((b) => b.enabled)).toBe(true);
  });

  it('sorts a copy by width without mutating the input', () => {
    const input = [...bps].reverse();
    const sorted = sortBreakpoints(input);
    expect(sorted.map((b) => b.width)).toEqual([375, 768, 1280, 1536]);
    expect(input.map((b) => b.width)).toEqual([1536, 1280, 768, 375]);
  });

  it('rejects duplicate ids, duplicate widths and non-positive widths', () => {
    expect(() => sortBreakpoints([bps[0], { ...bps[0], width: 999 }])).toThrow(/duplicate breakpoint id/);
    expect(() => sortBreakpoints([bps[0], { ...bps[1], width: 375 }])).toThrow(/duplicate breakpoint width/);
    expect(() => sortBreakpoints([{ ...bps[0], width: 0 }])).toThrow(/width/);
  });

  it('upserts, disables and removes breakpoints immutably', () => {
    const added = upsertBreakpoint(bps, { id: 'xs', name: 'Small', width: 320, enabled: true });
    expect(added.map((b) => b.id)).toEqual(['xs', 'mobile', 'tablet', 'desktop', 'wide']);
    expect(bps).toHaveLength(4);

    const disabled = setBreakpointEnabled(bps, 'tablet', false);
    expect(disabled.find((b) => b.id === 'tablet')?.enabled).toBe(false);
    expect(bps.find((b) => b.id === 'tablet')?.enabled).toBe(true);
    expect(() => setBreakpointEnabled(bps, 'nope', false)).toThrow(/unknown breakpoint/);

    expect(removeBreakpoint(bps, 'tablet').map((b) => b.id)).toEqual(['mobile', 'desktop', 'wide']);
  });
});

describe('mobile-first override resolution', () => {
  const n = node(
    { 'font-size': '16px', color: 'black' },
    { tablet: { 'font-size': '20px' }, desktop: { 'font-size': '24px', color: 'navy' } },
  );

  it('falls back to base below the first override', () => {
    expect(resolveProperty(n, bps, 'mobile', 'font-size')).toEqual({ value: '16px', source: 'base' });
    expect(resolveProperty(n, bps, null, 'font-size')).toEqual({ value: '16px', source: 'base' });
  });

  it('uses the nearest smaller-or-equal enabled override, then inherits upward', () => {
    expect(resolveProperty(n, bps, 'tablet', 'font-size')).toEqual({ value: '20px', source: 'tablet' });
    expect(resolveProperty(n, bps, 'wide', 'font-size')).toEqual({ value: '24px', source: 'desktop' });
    expect(resolveProperty(n, bps, 'desktop', 'color')).toEqual({ value: 'navy', source: 'desktop' });
    expect(resolveProperty(n, bps, 'tablet', 'color')).toEqual({ value: 'black', source: 'base' });
  });

  it('skips disabled breakpoints during resolution but resolves at their width', () => {
    const withTabletOff = setBreakpointEnabled(bps, 'tablet', false);
    // Desktop inherits from mobile/base, not the disabled tablet override.
    expect(resolveProperty(n, withTabletOff, 'desktop', 'font-size').value).toBe('24px');
    const onlyTablet = node(n.props, { tablet: { 'font-size': '20px' } });
    expect(resolveProperty(onlyTablet, withTabletOff, 'desktop', 'font-size')).toEqual({
      value: '16px',
      source: 'base',
    });
    expect(resolveProperty(onlyTablet, withTabletOff, 'tablet', 'font-size').value).toBe('16px');
  });

  it('rejects unknown target breakpoints and missing properties', () => {
    expect(() => resolveProperty(n, bps, 'nope', 'font-size')).toThrow(/unknown breakpoint/);
    expect(resolveProperty(n, bps, 'desktop', 'missing')).toEqual({ value: undefined, source: 'base' });
  });

  it('resolves all effective props for a breakpoint', () => {
    expect(resolveEffectiveProps(n, bps, 'desktop')).toEqual({ 'font-size': '24px', color: 'navy' });
    expect(resolveEffectiveProps(n, bps, null)).toEqual({ 'font-size': '16px', color: 'black' });
  });
});

describe('effective props for a whole tree', () => {
  it('maps every node id (including slot children) to its props at a breakpoint', () => {
    const child = { ...node({ 'font-size': '16px' }, { desktop: { 'font-size': '24px' } }), id: 'child' };
    const slotted = { ...node({ color: 'red' }), id: 'slotted' };
    const root: SceneNode = {
      ...node({ padding: '8px' }, { tablet: { padding: '16px' } }),
      id: 'root',
      children: [child],
      component: { componentId: 'card', slots: { body: [slotted] } },
    };
    const map = effectivePropsByNodeId(root, bps, 'desktop');
    expect(map.get('root')).toEqual({ padding: '16px' });
    expect(map.get('child')).toEqual({ 'font-size': '24px' });
    expect(map.get('slotted')).toEqual({ color: 'red' });
  });

  it('reuses resolved records for unchanged nodes so memoized subtrees can bail', () => {
    const child = { ...node({ 'font-size': '16px' }), id: 'child' };
    const root: SceneNode = { ...node({ padding: '8px' }), id: 'root', children: [child] };
    const first = effectivePropsByNodeId(root, bps, bps[0].id);
    const second = effectivePropsByNodeId(root, bps, bps[0].id);
    expect(second.get('child')).toBe(first.get('child'));

    // Editing the child invalidates only the child's record.
    const editedChild = { ...child, props: { ...child.props, 'font-size': '72px' } };
    const editedRoot = { ...root, children: [editedChild] };
    const third = effectivePropsByNodeId(editedRoot, bps, bps[0].id);
    expect(third.get('child')).not.toBe(first.get('child'));
    expect(third.get('child')?.['font-size']).toBe('72px');

    // A breakpoint width change invalidates the cascade for the same node.
    const widened = bps.map((bp, index) => (index === 0 ? { ...bp, width: bp.width + 10 } : bp));
    const fourth = effectivePropsByNodeId(root, widened, widened[0].id);
    expect(fourth.get('child')).not.toBe(first.get('child'));
  });
});

describe('override mutation (immutable)', () => {
  it('counts overrides per breakpoint for inspector badges', () => {
    const n = node(
      { a: '1' },
      { mobile: { a: '2' }, tablet: { a: '3', b: '4' }, desktop: { c: '5' } },
    );
    expect(overrideCounts(n)).toEqual({ mobile: 1, tablet: 2, desktop: 1 });
    expect(totalOverrideCount(n)).toBe(4);
    expect(overrideCounts(node({}))).toEqual({});
    expect(totalOverrideCount(node({}))).toBe(0);
  });

  it('sets and clears overrides, omitting emptied records', () => {
    const base = node({ 'font-size': '16px' });
    const withOverride = setOverride(base, 'tablet', 'font-size', '20px');
    expect(withOverride.overrides).toEqual({ tablet: { 'font-size': '20px' } });
    expect(base.overrides).toBeUndefined();

    const replaced = setOverride(withOverride, 'tablet', 'font-size', '22px');
    expect(replaced.overrides).toEqual({ tablet: { 'font-size': '22px' } });

    const cleared = clearOverride(replaced, 'tablet', 'font-size');
    expect(cleared.overrides).toBeUndefined();
    expect(clearOverride(withOverride, 'tablet').overrides).toBeUndefined();
    // Clearing what is not there is a no-op returning the same node.
    expect(clearOverride(base, 'tablet', 'font-size')).toBe(base);
  });

  it('prunes a removed breakpoint\u2019s overrides from the whole tree, sharing untouched branches', () => {
    const child: SceneNode = { ...node({ color: 'red' }, { tablet: { color: 'blue' }, desktop: { color: 'green' } }), id: 'child' };
    const sibling: SceneNode = { ...node({ color: 'gray' }), id: 'sibling' };
    const root: SceneNode = { ...node({}), id: 'root', children: [child, sibling] };

    const pruned = pruneBreakpointOverrides(root, 'tablet');
    expect(pruned.children[0].overrides).toEqual({ desktop: { color: 'green' } });
    expect(pruned.children[1]).toBe(sibling);
    expect(child.overrides).toEqual({ tablet: { color: 'blue' }, desktop: { color: 'green' } });
    expect(pruneBreakpointOverrides(root, 'wide')).toBe(root);
  });

  it('prunes overrides inside component slot children too', () => {
    const slotted = node({ color: 'red' }, { tablet: { color: 'blue' } });
    slotted.id = 'slotted';
    const instance: SceneNode = {
      id: 'inst',
      type: 'component',
      name: 'Card',
      props: {},
      children: [],
      component: { componentId: 'card', slots: { body: [slotted] } },
    };
    const root: SceneNode = { ...node({}), id: 'root', children: [instance] };
    const pruned = pruneBreakpointOverrides(root, 'tablet');
    expect(pruned.children[0].component?.slots?.body[0].overrides).toBeUndefined();
    expect(instance.component?.slots?.body[0].overrides).toEqual({ tablet: { color: 'blue' } });
  });
});
