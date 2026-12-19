// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TokenUsageEntry } from '../core/tokens';
import type { TokenGroup } from '../core/types';
import { TokenPanel } from './TokenPanel';

afterEach(() => cleanup());

const groups: TokenGroup[] = [
  {
    id: 'color',
    name: 'Color',
    tokens: [
      { id: 'color/primary', name: 'Primary', value: '#7b6cf6', type: 'color' },
      { id: 'color/text', name: 'Text', value: '#1b1e28', type: 'color' },
    ],
  },
  {
    id: 'space',
    name: 'Space',
    tokens: [{ id: 'space/md', name: 'Medium', value: '16px', type: 'spacing' }],
  },
];

const usages = new Map<string, TokenUsageEntry[]>([
  [
    'color/primary',
    [
      {
        tokenId: 'color/primary',
        pageId: 'home',
        pageName: 'Home',
        nodeId: 'h1',
        nodeName: 'Title',
        nodeType: 'heading',
        property: 'color',
        kind: 'prop',
      },
      {
        tokenId: 'color/primary',
        componentId: 'card-def',
        componentName: 'CardDef',
        nodeId: 'def-h',
        nodeName: 'Card title',
        nodeType: 'heading',
        property: 'background-color',
        kind: 'state-prop',
        state: 'hover',
      },
    ],
  ],
  [
    'color/ghost',
    [
      {
        tokenId: 'color/ghost',
        pageId: 'home',
        pageName: 'Home',
        nodeId: 'p1',
        nodeName: 'Body text',
        nodeType: 'paragraph',
        property: 'color',
        kind: 'prop',
      },
    ],
  ],
]);

describe('TokenPanel resource editor (SPEC-0007 S3)', () => {
  it('filters the list by search and shows counts', () => {
    render(<TokenPanel bare groups={groups} onUpsert={vi.fn()} onRemove={vi.fn()} usages={usages} />);
    fireEvent.change(screen.getByLabelText('Search tokens'), { target: { value: 'text' } });
    expect(document.getElementById('token-row-color/text')).toBeTruthy();
    expect(document.getElementById('token-row-color/primary')).toBeNull();
    expect(screen.getByText(/1 of 2/)).toBeTruthy();
  });

  it('jumps from a where-used entry and shows orphaned references', () => {
    const onJump = vi.fn();
    render(
      <TokenPanel bare groups={groups} onUpsert={vi.fn()} onRemove={vi.fn()} usages={usages} onJump={onJump} />,
    );
    // Default selection: color/primary, with page + component usage groups.
    expect(screen.getByText('Home')).toBeTruthy();
    expect(screen.getByText('CardDef')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Title/ }));
    expect(onJump).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 'h1', pageId: 'home' }));
    // Dangling refs stay findable in the orphans section.
    expect(screen.getByText('color/ghost')).toBeTruthy();
    expect(screen.getByText(/token missing/)).toBeTruthy();
  });

  it('toggles the dependency graph and duplicates the selected token', () => {
    const onUpsert = vi.fn();
    const { container } = render(
      <TokenPanel bare groups={groups} onUpsert={onUpsert} onRemove={vi.fn()} usages={usages} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Graph' }));
    expect(container.querySelector('.token-graph')).toBeTruthy();
    expect(screen.getByTitle('Home')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate token color/primary' }));
    expect(onUpsert).toHaveBeenCalledWith(
      'color',
      expect.objectContaining({ id: 'color/primary-copy', name: 'Primary copy', value: '#7b6cf6' }),
    );
  });

  it('deletes an unused token immediately with an undo status line', () => {
    const onRemove = vi.fn();
    render(<TokenPanel bare groups={groups} onUpsert={vi.fn()} onRemove={onRemove} usages={usages} />);
    fireEvent.click(document.getElementById('token-row-space/md') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Delete token space/md' }));
    expect(onRemove).toHaveBeenCalledWith('space/md');
    expect(screen.getByRole('status').textContent).toContain('Token deleted: space/md');
  });
});
