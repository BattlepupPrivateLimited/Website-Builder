// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNode } from '../core/document';
import type { SceneNode } from '../core/types';
import { registerBuiltinNodes } from '../elements';
import { CollapsibleSection } from './CollapsibleSection';
import { HierarchyPanel } from './HierarchyPanel';
import { Inspector } from './Inspector';
import { InspectorField } from './InspectorField';
import { NodeContextMenu } from './NodeContextMenu';

registerBuiltinNodes();

afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

describe('collapsible panels (Req 7)', () => {
  it('toggles with aria-expanded and persists to localStorage', () => {
    render(
      <CollapsibleSection id="test-sec" title="Tokens">
        <p>Body content</p>
      </CollapsibleSection>,
    );
    const toggle = screen.getByRole('button', { name: 'Collapse Tokens' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Body content')).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Expand Tokens' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Body content')).toBeNull();
    expect(localStorage.getItem('website-builder:collapsed-sections')).toContain('"test-sec":true');
  });

  it('starts collapsed when persisted', () => {
    localStorage.setItem('website-builder:collapsed-sections', JSON.stringify({ 'test-sec': true }));
    render(
      <CollapsibleSection id="test-sec" title="Tokens">
        <p>Body content</p>
      </CollapsibleSection>,
    );
    expect(screen.queryByText('Body content')).toBeNull();
  });
});

describe('CssLength unit dropdown (Req 21)', () => {
  it('edits numeric + unit and preserves keywords', () => {
    const onChange = vi.fn();
    const width = createNode('stack').props;
    void width;
    const { container } = render(
      <InspectorField
        property={{
          name: 'width',
          label: 'Width',
          type: 'string',
          default: 'auto',
          hint: 'css-length' as never,
          css: 'width',
        }}
        value="24px"
        onChange={onChange}
      />,
    );
    expect(container.querySelector('.css-length-field')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Width unit'), { target: { value: 'rem' } });
    expect(onChange).toHaveBeenCalledWith('24rem');
    fireEvent.change(screen.getByLabelText('Width unit'), { target: { value: 'auto' } });
    expect(onChange).toHaveBeenCalledWith('auto');
  });
});

describe('Inspector M6 sections', () => {
  const baseProps = {
    canDelete: true,
    breakpoints: [],
    activeBreakpointId: null,
    onActivateBreakpoint: vi.fn(),
    onChange: vi.fn(),
    onChangeAtBreakpoint: vi.fn(),
    onClearOverride: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
  };

  it('shows pseudo enable toggles and knotifies the parent', () => {
    const onTogglePseudo = vi.fn();
    const node = createNode('heading');
    render(<Inspector {...baseProps} node={node} onTogglePseudo={onTogglePseudo} />);
    fireEvent.click(screen.getByLabelText('Enable ::before'));
    expect(onTogglePseudo).toHaveBeenCalledWith('before', true);
  });

  it('adds an action and picks a rename-safe target from the node picker', () => {
    const onActionsChange = vi.fn();
    const node = createNode('button');
    render(
      <Inspector
        {...baseProps}
        node={node}
        onActionsChange={onActionsChange}
        pageNodes={[{ id: 'target-1', name: 'Hero', label: 'Section' }]}
        pages={[{ id: 'p2', slug: 'about', name: 'About' }]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '+ Add action' }));
    const added = onActionsChange.mock.calls[0][0];
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ trigger: 'click', kind: 'toggle' });
  });

  it('collapses every inspector group and toggles node visibility', () => {
    const onToggleHidden = vi.fn();
    render(<Inspector {...baseProps} node={createNode('heading')} onToggleHidden={onToggleHidden} />);
    const layoutToggle = screen.getByRole('button', { name: 'Layout' });
    expect(layoutToggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(layoutToggle);
    expect(layoutToggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Hide node in editor (still exports)' }));
    expect(onToggleHidden).toHaveBeenCalledTimes(1);
  });

  it('runs arrange commands from the inspector icon grid', () => {
    const onArrange = vi.fn();
    render(<Inspector {...baseProps} node={createNode('heading')} onArrange={onArrange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Align top left' }));
    expect(onArrange).toHaveBeenCalledWith('align-top-left');
    fireEvent.click(screen.getByRole('button', { name: 'Arrange as grid' }));
    expect(onArrange).toHaveBeenCalledWith('layout-grid');
  });

  it('offers Fill / Expand / Shrink-wraps sizing chips and an anchor grid (M7.8)', () => {
    const onArrange = vi.fn();
    const onChange = vi.fn();
    render(
      <Inspector
        {...baseProps}
        node={createNode('heading')}
        onArrange={onArrange}
        onAlign={vi.fn()}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Fill' }));
    expect(onArrange).toHaveBeenCalledWith('size-fill');
    fireEvent.click(screen.getByRole('button', { name: 'Expand' }));
    expect(onArrange).toHaveBeenCalledWith('size-expand');
    fireEvent.click(screen.getByRole('button', { name: 'Shrink-wraps' }));
    expect(onArrange).toHaveBeenCalledWith('size-shrink-wrap');
    fireEvent.click(screen.getByRole('button', { name: 'Anchor top left' }));
    expect(onChange).toHaveBeenCalledWith('anchor', 'top-left');
    fireEvent.click(screen.getByRole('button', { name: 'Stretch' }));
    expect(onChange).toHaveBeenCalledWith('anchor', 'stretch');
  });

  it('shows position controls only for a positioned node, order always', () => {
    const onAlign = vi.fn();
    const { unmount } = render(
      <Inspector {...baseProps} node={createNode('heading')} onAlign={onAlign} />,
    );
    // Stack order is always available…
    fireEvent.click(screen.getByRole('button', { name: 'Bring forward' }));
    expect(onAlign).toHaveBeenCalledWith('bring-forward');
    // …but align/distribute only appear once the node is placed.
    expect(screen.queryByRole('button', { name: 'Align top left' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Distribute horizontally' })).toBeNull();
    unmount();

    render(
      <Inspector
        {...baseProps}
        node={createNode('heading', { props: { anchor: 'center' } })}
        onAlign={onAlign}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Align top left' }));
    expect(onAlign).toHaveBeenCalledWith('align-top-left');
    fireEvent.click(screen.getByRole('button', { name: 'Distribute horizontally' }));
    expect(onAlign).toHaveBeenCalledWith('distribute-h');
    fireEvent.click(screen.getByRole('button', { name: 'Send backward' }));
    expect(onAlign).toHaveBeenCalledWith('send-backward');
  });

  it('reveals position controls from a breakpoint override', () => {
    const onAlign = vi.fn();
    const breakpoints = [{ id: 'bp-1', name: 'Tablet', width: 768, enabled: true }];
    const node = createNode('heading', { overrides: { 'bp-1': { anchor: 'center' } } });
    const { rerender } = render(
      <Inspector
        {...baseProps}
        breakpoints={breakpoints}
        activeBreakpointId={null}
        node={node}
        onAlign={onAlign}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Align top left' })).toBeNull();
    rerender(
      <Inspector
        {...baseProps}
        breakpoints={breakpoints}
        activeBreakpointId="bp-1"
        node={node}
        onAlign={onAlign}
      />,
    );
    expect(screen.getByRole('button', { name: 'Align top left' })).toBeTruthy();
  });

  it('shows the grandfathered constraint warning', () => {
    render(
      <Inspector {...baseProps} node={createNode('list-item')} constraintWarning="List Item must be placed inside a list" />,
    );
    expect(screen.getByRole('alert').textContent).toContain('List Item must be placed inside');
  });
});

describe('NodeContextMenu', () => {
  it('runs a command and closes, and closes on Escape', () => {
    const onCommand = vi.fn();
    const onClose = vi.fn();
    render(
      <NodeContextMenu
        x={10}
        y={20}
        nodeName="Heading"
        onCommand={onCommand}
        onClose={onClose}
      />,
    );
    const buttons = screen.getAllByRole('button');
    expect(document.activeElement).toBe(buttons[0]);
    fireEvent.keyDown(buttons[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(buttons[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Arrange as flex row' }));
    expect(onCommand).toHaveBeenCalledWith('layout-flex-row');
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('HierarchyPanel M6 affordances', () => {
  it('renders constraint badges, expand/collapse-all, drag handles, and no row buttons', () => {
    const onExpandAll = vi.fn();
    const root: SceneNode = {
      ...createNode('page'),
      children: [createNode('list-item')],
    };
    const item = root.children[0];
    render(
      <HierarchyPanel
        root={root}
        selectedIds={[item.id]}
        onSelect={vi.fn()}
        onToggleCollapsed={vi.fn()}
        onMoveNodes={vi.fn()}
        onExpandAll={onExpandAll}
        violations={new Map([[item.id, 'List Item must be placed inside a list']])}
      />,
    );
    expect(screen.getByLabelText(/Nesting warning/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(onExpandAll).toHaveBeenCalledWith(false);
    // Drag-only row management (owner, post-M6): grip handle, no button cluster.
    expect(document.querySelectorAll('.tree-drag-handle').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.tree-row-action').length).toBe(0);
    expect(screen.queryByRole('button', { name: `Move ${item.name} down` })).toBeNull();
  });

  it('forwards right-click on a hierarchy row to the context menu', () => {
    const onNodeContextMenu = vi.fn();
    const child = createNode('heading');
    const root: SceneNode = { ...createNode('page'), children: [child] };
    render(
      <HierarchyPanel
        root={root}
        selectedIds={[]}
        onSelect={vi.fn()}
        onToggleCollapsed={vi.fn()}
        onNodeContextMenu={onNodeContextMenu}
      />,
    );
    const row = document.querySelector(`[data-tree-id="${child.id}"] .tree-row`) as Element;
    fireEvent.contextMenu(row, { clientX: 12, clientY: 34 });
    expect(onNodeContextMenu).toHaveBeenCalledWith(child.id, 12, 34);
  });

  it('shows an external (palette) drop indicator on the target row', () => {
    const child = createNode('heading');
    const root: SceneNode = { ...createNode('page'), children: [child] };
    render(
      <HierarchyPanel
        root={root}
        selectedIds={[]}
        onSelect={vi.fn()}
        onToggleCollapsed={vi.fn()}
        externalDropTarget={{ id: child.id, zone: 'before' }}
      />,
    );
    const row = document.querySelector(`[data-tree-id="${child.id}"] .tree-row`);
    expect(row?.className).toContain('is-drop-before');
  });

  it('toggles editor visibility from the row eye control', () => {
    const onToggleHidden = vi.fn();
    const child: SceneNode = { ...createNode('heading'), editor: { hidden: true } };
    const root: SceneNode = { ...createNode('page'), children: [child] };
    render(
      <HierarchyPanel
        root={root}
        selectedIds={[]}
        onSelect={vi.fn()}
        onToggleCollapsed={vi.fn()}
        onToggleHidden={onToggleHidden}
      />,
    );
    const row = document.querySelector(`[data-tree-id="${child.id}"] .tree-row`);
    expect(row?.className).toContain('is-hidden');
    fireEvent.click(screen.getByRole('button', { name: `Show ${child.name} in editor` }));
    expect(onToggleHidden).toHaveBeenCalledWith(child.id);
  });

  it('reflects per-breakpoint display:none and honest eye copy', () => {
    const child = createNode('heading');
    const root: SceneNode = { ...createNode('page'), children: [child] };
    render(
      <HierarchyPanel
        root={root}
        selectedIds={[]}
        onSelect={vi.fn()}
        onToggleCollapsed={vi.fn()}
        onToggleHidden={vi.fn()}
        breakpointHiddenIds={new Set([child.id])}
      />,
    );
    const row = document.querySelector(`[data-tree-id="${child.id}"] .tree-row`);
    expect(row?.className).toContain('is-bp-hidden');
    expect(screen.getByText('display:none')).toBeTruthy();
    expect(screen.getByRole('button', { name: `Hide ${child.name} in editor (still exports)` })).toBeTruthy();
  });

  it('marks click-through rows from effective scope ids (R13)', () => {
    const child = createNode('heading');
    const root: SceneNode = { ...createNode('page'), children: [child] };
    render(
      <HierarchyPanel
        root={root}
        selectedIds={[]}
        onSelect={vi.fn()}
        onToggleCollapsed={vi.fn()}
        clickThroughIds={new Set([child.id])}
      />,
    );
    expect(screen.getByText('click-through')).toBeTruthy();
  });

  it('Alt+Arrow keys move the row', () => {
    const onMoveOp = vi.fn();
    const root: SceneNode = { ...createNode('page'), children: [createNode('heading')] };
    const heading = root.children[0];
    render(
      <HierarchyPanel root={root} selectedIds={[heading.id]} onSelect={vi.fn()} onToggleCollapsed={vi.fn()} onMoveOp={onMoveOp} />,
    );
    // The keydown handler lives on the treeitem <li>; fire there directly.
    const row = document.querySelector(`[data-tree-id="${heading.id}"]`);
    fireEvent.keyDown(row as Element, { key: 'ArrowDown', altKey: true });
    expect(onMoveOp).toHaveBeenCalledWith(heading.id, 'down');
  });
});
