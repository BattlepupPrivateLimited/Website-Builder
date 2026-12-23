// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BREAKPOINTS } from '../core/breakpoints';
import { exportedProp } from '../core/properties';
import { registerNode } from '../core/registry';
import { PropertyHint, PropertyUsage, type Breakpoint, type PropertyDef, type SceneNode } from '../core/types';
import { Inspector, isContextuallyVisible } from './Inspector';
import { InspectorField } from './InspectorField';

registerNode({
  type: 'test/heading',
  label: 'Heading',
  category: 'Test',
  tag: 'h2',
  properties: [
    exportedProp({ name: 'font-size', label: 'Font Size', type: 'string', default: '16px', css: 'font-size' }),
    exportedProp({ name: 'padding', label: 'Padding', type: 'string', default: '8px', css: 'padding' }),
    exportedProp({ name: 'color', label: 'Color', type: 'string', default: 'black', css: 'color' }),
    exportedProp({
      name: 'secret',
      label: 'Secret',
      type: 'string',
      default: 'x',
      usage: PropertyUsage.Storage | PropertyUsage.Editor | PropertyUsage.Advanced,
    }),
  ],
});

const node: SceneNode = {
  id: 'n1',
  type: 'test/heading',
  name: 'Title',
  props: { 'font-size': '16px', padding: '8px', color: 'black' },
  overrides: {
    mobile: { color: 'red' },
    tablet: { 'font-size': '20px', padding: '12px' },
  },
  children: [],
};

function setup(
  activeBreakpointId: string | null = 'tablet',
  breakpoints: Breakpoint[] = [...DEFAULT_BREAKPOINTS],
) {
  const handlers = {
    onChange: vi.fn(),
    onChangeAtBreakpoint: vi.fn(),
    onClearOverride: vi.fn(),
    onActivateBreakpoint: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
  };
  render(
    <Inspector
      node={node}
      canDelete
      breakpoints={breakpoints}
      activeBreakpointId={activeBreakpointId}
      {...handlers}
    />,
  );
  return handlers;
}

describe('contextual inspector controls', () => {
  const prop = (name: string): PropertyDef => ({ name, label: name, type: 'string', default: '' });

  it('shows flex-only and grid-only container props only in their context', () => {
    expect(isContextuallyVisible(prop('direction'), 'flex')).toBe(true);
    expect(isContextuallyVisible(prop('direction'), 'grid')).toBe(false);
    expect(isContextuallyVisible(prop('grid-template-columns'), 'grid')).toBe(true);
    expect(isContextuallyVisible(prop('grid-template-columns'), 'flex')).toBe(false);
    expect(isContextuallyVisible(prop('gap'), 'flex')).toBe(true);
    expect(isContextuallyVisible(prop('gap'), 'grid')).toBe(true);
    expect(isContextuallyVisible(prop('gap'), 'block')).toBe(false);
  });

  it('shows item props from the parent display, hiding them at the root', () => {
    expect(isContextuallyVisible(prop('flex-grow'), 'block', 'flex')).toBe(true);
    expect(isContextuallyVisible(prop('flex-grow'), 'block', 'grid')).toBe(false);
    expect(isContextuallyVisible(prop('grid-column'), 'block', 'grid')).toBe(true);
    expect(isContextuallyVisible(prop('grid-column'), 'block', 'flex')).toBe(false);
    expect(isContextuallyVisible(prop('align-self'), 'block', 'grid')).toBe(true);
    expect(isContextuallyVisible(prop('order'), 'block', 'flex')).toBe(true);
    expect(isContextuallyVisible(prop('flex-grow'), 'block', '')).toBe(false);
  });

  it('shows per-edge offsets only for edges pinned by the anchor (R15)', () => {
    expect(isContextuallyVisible(prop('offset-left'), 'block', undefined, '')).toBe(false);
    expect(isContextuallyVisible(prop('offset-left'), 'block', undefined, 'top-left')).toBe(true);
    expect(isContextuallyVisible(prop('offset-right'), 'block', undefined, 'top-left')).toBe(false);
    expect(isContextuallyVisible(prop('offset-top'), 'block', undefined, 'top-center')).toBe(true);
    expect(isContextuallyVisible(prop('offset-left'), 'block', undefined, 'center')).toBe(false);
    for (const edge of ['offset-left', 'offset-right', 'offset-top', 'offset-bottom']) {
      expect(isContextuallyVisible(prop(edge), 'block', undefined, 'stretch')).toBe(true);
    }
  });
});

describe('Inspector breakpoint editing', () => {
  afterEach(() => cleanup());
  it('shows effective values at the active breakpoint with source badges', () => {
    setup('tablet');
    expect((screen.getByLabelText(/Font Size, Overridden here/) as HTMLInputElement).value).toBe('20px');
    expect(screen.getByText('Inherited from Mobile')).toBeTruthy();
    // Font Size and Padding are both overridden at tablet.
    expect(screen.getAllByText('Overridden here')).toHaveLength(2);
  });

  it('writes overrides at the active breakpoint and resets them', () => {
    const handlers = setup('tablet');
    fireEvent.change(screen.getByLabelText(/Font Size, Overridden here/), { target: { value: '99px' } });
    expect(handlers.onChangeAtBreakpoint).toHaveBeenCalledWith('tablet', 'font-size', '99px');
    expect(handlers.onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByLabelText('Reset Font Size override')[0]);
    expect(handlers.onClearOverride).toHaveBeenCalledWith('tablet', 'font-size');
  });

  it('shows per-breakpoint override counts and jumps to a breakpoint on click', () => {
    const handlers = setup('tablet');
    expect(screen.getByRole('button', { name: /Mobile 1/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Tablet 2/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Desktop 0/ }));
    expect(handlers.onActivateBreakpoint).toHaveBeenCalledWith('desktop');
  });

  it('filters to overridden fields only', () => {
    setup('tablet');
    fireEvent.click(screen.getByLabelText('Overrides only'));
    expect(screen.queryByLabelText('Color')).toBeNull();
    expect(screen.getByLabelText(/Font Size, Overridden here/)).toBeTruthy();
    expect(screen.getByLabelText(/Padding, Overridden here/)).toBeTruthy();
  });

  it('falls back to base editing when the active breakpoint is disabled', () => {
    const bps = DEFAULT_BREAKPOINTS.map((bp) => (bp.id === 'tablet' ? { ...bp, enabled: false } : { ...bp }));
    const handlers = setup('tablet', bps);
    expect((screen.getByLabelText('Font Size') as HTMLInputElement).value).toBe('16px');
    expect(screen.queryByText('Overridden here')).toBeNull();
    fireEvent.change(screen.getByLabelText('Font Size'), { target: { value: '18px' } });
    expect(handlers.onChange).toHaveBeenCalledWith('font-size', '18px');
    expect(handlers.onChangeAtBreakpoint).not.toHaveBeenCalled();
  });

  it('disables the overrides-only filter in base mode', () => {
    setup(null);
    expect((screen.getByLabelText('Overrides only') as HTMLInputElement).disabled).toBe(true);
  });

  it('filters properties by the search field', () => {
    setup(null);
    fireEvent.change(screen.getByLabelText('Search properties'), { target: { value: 'Font' } });
    expect(screen.getByLabelText('Font Size')).toBeTruthy();
    expect(screen.queryByLabelText('Padding')).toBeNull();
    fireEvent.click(screen.getByLabelText('Clear property search'));
    expect(screen.getByLabelText('Padding')).toBeTruthy();
  });

  it('keeps Advanced-flagged properties folded until expanded', () => {
    setup('tablet');
    expect(screen.queryByLabelText('Secret')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }));
    expect(screen.getByLabelText('Secret')).toBeTruthy();
  });

  it('edits base props in base mode through onChange', () => {
    const handlers = setup(null);
    expect((screen.getByLabelText('Font Size') as HTMLInputElement).value).toBe('16px');
    expect(screen.queryByText('Overridden here')).toBeNull();
    fireEvent.change(screen.getByLabelText('Font Size'), { target: { value: '18px' } });
    expect(handlers.onChange).toHaveBeenCalledWith('font-size', '18px');
    expect(handlers.onChangeAtBreakpoint).not.toHaveBeenCalled();
  });
});

describe('Inspector content properties', () => {
  registerNode({
    type: 'test/content-heading',
    label: 'Content Heading',
    category: 'Test',
    tag: 'h2',
    properties: [
      exportedProp({ name: 'text', label: 'Text', type: 'text', default: 'Hello', content: true }),
      exportedProp({ name: 'color', label: 'Color', type: 'string', default: 'black', css: 'color' }),
    ],
  });

  const contentNode: SceneNode = {
    id: 'content-1',
    type: 'test/content-heading',
    name: 'Heading',
    props: { text: 'Hello', color: 'black' },
    children: [],
  };

  afterEach(() => cleanup());

  it('writes content props to the base scope at a breakpoint, CSS props to the override', () => {
    const onChange = vi.fn();
    const onChangeAtBreakpoint = vi.fn();
    render(
      <Inspector
        node={contentNode}
        canDelete
        breakpoints={[...DEFAULT_BREAKPOINTS]}
        activeBreakpointId="tablet"
        onActivateBreakpoint={() => undefined}
        onChange={onChange}
        onChangeAtBreakpoint={onChangeAtBreakpoint}
        onClearOverride={() => undefined}
        onRename={() => undefined}
        onDelete={() => undefined}
      />,
    );

    // Content becomes element text, not CSS: a breakpoint override never exports.
    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Hi' } });
    expect(onChange).toHaveBeenCalledWith('text', 'Hi');
    expect(onChangeAtBreakpoint).not.toHaveBeenCalled();

    // A normal CSS property still writes the breakpoint override.
    fireEvent.change(screen.getByLabelText('Color'), { target: { value: 'red' } });
    expect(onChangeAtBreakpoint).toHaveBeenCalledWith('tablet', 'color', 'red');
  });
});

describe('Inspector property search', () => {
  registerNode({
    type: 'test/card',
    label: 'Card',
    category: 'Test',
    tag: 'div',
    properties: [
      exportedProp({ name: 'padding', label: 'Padding', type: 'string', default: '8px', group: 'Layout' }),
      exportedProp({ name: 'width', label: 'Width', type: 'string', default: 'auto', group: 'Layout' }),
      exportedProp({
        name: 'background-color',
        label: 'Background Color',
        type: 'color',
        default: '#ffffff',
        group: 'Appearance',
      }),
      exportedProp({
        name: 'border-radius',
        label: 'Border Radius',
        type: 'string',
        default: '0px',
        group: 'Appearance',
        tooltip: 'Round the corners',
      }),
    ],
  });

  const card: SceneNode = {
    id: 'card-1',
    type: 'test/card',
    name: 'Card',
    props: {},
    children: [],
  };

  afterEach(() => cleanup());

  function renderCard(selected: SceneNode = card) {
    return render(
      <Inspector
        node={selected}
        canDelete
        breakpoints={[...DEFAULT_BREAKPOINTS]}
        activeBreakpointId={null}
        onActivateBreakpoint={() => undefined}
        onChange={() => undefined}
        onChangeAtBreakpoint={() => undefined}
        onClearOverride={() => undefined}
        onRename={() => undefined}
        onDelete={() => undefined}
      />,
    );
  }

  it('filters fields by label and hides empty groups', () => {
    renderCard();
    fireEvent.change(screen.getByLabelText('Search properties'), { target: { value: 'background' } });
    expect(screen.getByLabelText('Background Color')).toBeTruthy();
    expect(screen.queryByLabelText('Padding')).toBeNull();
    expect(screen.getByRole('button', { name: 'Appearance' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Layout' })).toBeNull();
  });

  it('matches group names and is case-insensitive', () => {
    renderCard();
    fireEvent.change(screen.getByLabelText('Search properties'), { target: { value: 'LAYOUT' } });
    expect(screen.getByLabelText('Padding')).toBeTruthy();
    expect(screen.getByLabelText('Width')).toBeTruthy();
    expect(screen.queryByLabelText('Background Color')).toBeNull();
  });

  it('clearing the query restores every field', () => {
    renderCard();
    const search = screen.getByLabelText('Search properties');
    fireEvent.change(search, { target: { value: 'radius' } });
    expect(screen.queryByLabelText('Padding')).toBeNull();
    fireEvent.click(screen.getByLabelText('Clear property search'));
    expect(screen.getByLabelText('Padding')).toBeTruthy();
    expect(screen.getByLabelText('Background Color')).toBeTruthy();
  });

  it('shows a no-match empty state with a clear action', () => {
    renderCard();
    fireEvent.change(screen.getByLabelText('Search properties'), { target: { value: 'zzz' } });
    expect(screen.getByText(/No properties match/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByLabelText('Padding')).toBeTruthy();
  });

  it('Escape clears the query without leaving the field', () => {
    renderCard();
    const search = screen.getByLabelText('Search properties') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'padding' } });
    expect(screen.queryByLabelText('Background Color')).toBeNull();
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(search.value).toBe('');
    expect(screen.getByLabelText('Background Color')).toBeTruthy();
  });

  it('resets the query when the selected node changes', () => {
    const { rerender } = renderCard();
    fireEvent.change(screen.getByLabelText('Search properties'), { target: { value: 'padding' } });
    rerender(
      <Inspector
        node={node}
        canDelete
        breakpoints={[...DEFAULT_BREAKPOINTS]}
        activeBreakpointId={null}
        onActivateBreakpoint={() => undefined}
        onChange={() => undefined}
        onChangeAtBreakpoint={() => undefined}
        onClearOverride={() => undefined}
        onRename={() => undefined}
        onDelete={() => undefined}
      />,
    );
    expect((screen.getByLabelText('Search properties') as HTMLInputElement).value).toBe('');
    expect(screen.getByLabelText('Font Size')).toBeTruthy();
  });
});

describe('PageLink destination picker (SPEC-0006 R1)', () => {
  const pageProp = exportedProp({
    name: 'href-page-id',
    label: 'Link Page',
    type: 'string',
    default: '',
    hint: PropertyHint.PageLink,
  });
  const pages = [
    { id: 'home', name: 'Home', slug: '' },
    { id: 'about', name: 'About', slug: 'about' },
  ];

  afterEach(() => cleanup());

  it('lists project pages and writes the page id (rename-safe)', () => {
    const onChange = vi.fn();
    render(<InspectorField property={pageProp} value="" pages={pages} onChange={onChange} />);
    const select = screen.getByLabelText('Link Page') as HTMLSelectElement;
    expect(select.tagName).toBe('SELECT');
    expect(screen.getByRole('option', { name: 'Not set (use Destination URL)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'About (about)' })).toBeTruthy();
    fireEvent.change(select, { target: { value: 'about' } });
    expect(onChange).toHaveBeenCalledWith('about');
  });

  it('shows a missing-page option for a dangling stored id', () => {
    render(<InspectorField property={pageProp} value="ghost" pages={pages} onChange={() => undefined} />);
    expect(screen.getByRole('option', { name: 'ghost (missing page)' })).toBeTruthy();
  });
});

describe('NodeRef control picker (SPEC-0006 M7.7)', () => {
  const forProp = exportedProp({
    name: 'for',
    label: 'Linked Control ID',
    type: 'string',
    default: '',
    hint: PropertyHint.NodeRef,
  });
  const controls = [{ id: 'email', label: 'Text Input · Email' }];

  afterEach(() => cleanup());

  it('lists controls by HTML id and writes the id', () => {
    const onChange = vi.fn();
    render(<InspectorField property={forProp} value="" controlOptions={controls} onChange={onChange} />);
    const select = screen.getByLabelText('Linked Control ID') as HTMLSelectElement;
    expect(screen.getByRole('option', { name: 'Text Input · Email (#email)' })).toBeTruthy();
    fireEvent.change(select, { target: { value: 'email' } });
    expect(onChange).toHaveBeenCalledWith('email');
  });

  it('shows a missing-control option for a dangling id', () => {
    render(<InspectorField property={forProp} value="ghost" controlOptions={controls} onChange={() => undefined} />);
    expect(screen.getByRole('option', { name: 'ghost (missing control)' })).toBeTruthy();
  });
});
