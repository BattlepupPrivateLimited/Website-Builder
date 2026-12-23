// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerNode } from '../core/registry';
import type { SceneNode } from '../core/types';
import { HierarchyPanel } from './HierarchyPanel';

registerNode({ type: 'test/box', label: 'Box', category: 'Test', tag: 'div', properties: [] });

const tree: SceneNode = {
  id: 'root',
  type: 'test/box',
  name: 'Page',
  props: {},
  children: [
    { id: 'a', type: 'test/box', name: 'Alpha', props: {}, children: [] },
    { id: 'b', type: 'test/box', name: 'Beta', props: {}, children: [] },
  ],
};

describe('HierarchyPanel power-user interactions', () => {
  afterEach(() => cleanup());

  it('forwards ctrl/shift modifiers for multi-select', () => {
    const onSelect = vi.fn();
    render(
      <HierarchyPanel root={tree} selectedIds={['a']} onSelect={onSelect} onToggleCollapsed={vi.fn()} />,
    );
    fireEvent.click(screen.getByText('Beta'), { ctrlKey: true });
    expect(onSelect).toHaveBeenCalledWith('b', { toggle: true, range: false });
    fireEvent.click(screen.getByText('Beta'), { shiftKey: true });
    expect(onSelect).toHaveBeenCalledWith('b', { toggle: false, range: true });
    fireEvent.click(screen.getByText('Beta'));
    expect(onSelect).toHaveBeenCalledWith('b', { toggle: false, range: false });
  });

  it('navigates the tree with arrow keys and keeps one row in the tab order', () => {
    render(<HierarchyPanel root={tree} selectedIds={[]} onSelect={vi.fn()} onToggleCollapsed={vi.fn()} />);
    const rows = screen.getAllByRole('treeitem') as HTMLElement[];
    expect(rows.map((row) => row.tabIndex)).toEqual([0, -1, -1]);

    rows[0].focus();
    fireEvent.keyDown(rows[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1], { key: 'End' });
    expect(document.activeElement).toBe(rows[2]);
    fireEvent.keyDown(rows[2], { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(rows[1]);
  });

  it('jumps to matching rows with type-ahead', () => {
    render(<HierarchyPanel root={tree} selectedIds={[]} onSelect={vi.fn()} onToggleCollapsed={vi.fn()} />);
    const rows = screen.getAllByRole('treeitem') as HTMLElement[];
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1_000);
    rows[0].focus();
    fireEvent.keyDown(rows[0], { key: 'b' });
    expect(document.activeElement).toBe(rows[2]);
    // Past the 700ms reset window, a new letter starts a fresh search.
    now.mockReturnValue(2_000);
    fireEvent.keyDown(rows[2], { key: 'a' });
    expect(document.activeElement).toBe(rows[1]);
    now.mockRestore();
  });

  it('moves focus out of a focused input when a tree row is clicked', () => {
    render(<HierarchyPanel root={tree} selectedIds={[]} onSelect={vi.fn()} onToggleCollapsed={vi.fn()} />);
    const search = screen.getByLabelText('Search hierarchy') as HTMLInputElement;
    search.focus();
    expect(document.activeElement).toBe(search);
    fireEvent.click(screen.getByText('Beta'));
    expect(document.activeElement).not.toBe(search);
    expect(document.activeElement).toBe(screen.getByText('Beta').closest('[role="treeitem"]'));
  });

  it('filters rows by search query and clears it', () => {
    render(
      <HierarchyPanel root={tree} selectedIds={[]} onSelect={vi.fn()} onToggleCollapsed={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText('Search hierarchy'), { target: { value: 'alp' } });
    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.queryByText('Beta')).toBeNull();
    fireEvent.click(screen.getByLabelText('Clear search'));
    expect(screen.getByText('Beta')).toBeTruthy();
  });

  it('enables copy/paste actions from selection and clipboard state', () => {
    const onCopy = vi.fn();
    const onPaste = vi.fn();
    const { rerender } = render(
      <HierarchyPanel
        root={tree}
        selectedIds={[]}
        onSelect={vi.fn()}
        onToggleCollapsed={vi.fn()}
        onCopy={onCopy}
        onPaste={onPaste}
        canPaste={false}
      />,
    );
    expect((screen.getByRole('button', { name: 'Copy' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Paste' }) as HTMLButtonElement).disabled).toBe(true);

    rerender(
      <HierarchyPanel
        root={tree}
        selectedIds={['a']}
        onSelect={vi.fn()}
        onToggleCollapsed={vi.fn()}
        onCopy={onCopy}
        onPaste={onPaste}
        canPaste
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Paste' }));
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onPaste).toHaveBeenCalledTimes(1);
  });
});
