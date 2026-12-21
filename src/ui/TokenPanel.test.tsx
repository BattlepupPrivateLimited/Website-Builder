// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TokenUsageEntry } from '../core/tokens';
import type { TokenGroup } from '../core/types';
import { registerBuiltinNodes } from '../elements';
import { TokenPanel } from './TokenPanel';

registerBuiltinNodes();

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

  it('shows transitive blast radius and top hubs in the graph (S7)', () => {
    const aliasGroups: TokenGroup[] = [
      {
        id: 'color',
        name: 'Color',
        tokens: [
          { id: 'color/base', name: 'Base', value: '#123456', type: 'color' },
          { id: 'color/alias', name: 'Alias', value: 'var(--color-base)', type: 'color' },
        ],
      },
    ];
    const aliasUsages = new Map<string, TokenUsageEntry[]>([
      [
        'color/base',
        [
          {
            tokenId: 'color/base',
            pageId: 'home',
            pageName: 'Home',
            nodeId: 'h1',
            nodeName: 'Title',
            nodeType: 'heading',
            property: 'color',
            kind: 'prop',
          },
        ],
      ],
      [
        'color/alias',
        [
          {
            tokenId: 'color/alias',
            pageId: 'home',
            pageName: 'Home',
            nodeId: 'p1',
            nodeName: 'Body',
            nodeType: 'paragraph',
            property: 'background-color',
            kind: 'prop',
          },
        ],
      ],
    ]);
    render(
      <TokenPanel bare groups={aliasGroups} onUpsert={vi.fn()} onRemove={vi.fn()} usages={aliasUsages} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Graph' }));
    expect(screen.getByText(/1 direct use · 1 alias token · 2 affected in total/)).toBeTruthy();
    expect(screen.getByText('Alias · Alias')).toBeTruthy();
    expect(screen.getByText('Top hubs by blast radius')).toBeTruthy();
    // The alias usage is clickable in the graph and attributed to its node.
    expect(screen.getByTitle(/Body · background-color/)).toBeTruthy();
  });

  it('warns about alias blast radius when deleting a referenced token (S7)', () => {
    const aliasGroups: TokenGroup[] = [
      {
        id: 'color',
        name: 'Color',
        tokens: [
          { id: 'color/base', name: 'Base', value: '#123456', type: 'color' },
          { id: 'color/alias', name: 'Alias', value: 'var(--color-base)', type: 'color' },
        ],
      },
    ];
    const entry = (tokenId: string, nodeId: string): TokenUsageEntry => ({
      tokenId,
      pageId: 'home',
      pageName: 'Home',
      nodeId,
      nodeName: nodeId,
      nodeType: 'heading',
      property: 'color',
      kind: 'prop',
    });
    const aliasUsages = new Map<string, TokenUsageEntry[]>([
      ['color/base', [entry('color/base', 'a')]],
      ['color/alias', [entry('color/alias', 'b'), entry('color/alias', 'c')]],
    ]);
    render(
      <TokenPanel bare groups={aliasGroups} onUpsert={vi.fn()} onRemove={vi.fn()} usages={aliasUsages} />,
    );
    expect(screen.getByRole('button', { name: '3 references — focus references list' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete token color/base' }));
    expect(screen.getByText(/3 references will fall back/)).toBeTruthy();
    expect(screen.getByText(/including uses of 1 alias token/)).toBeTruthy();
  });

  it('applies a matching style preset and creates one from the selected node', () => {
    const onApplyPreset = vi.fn();
    const onCreatePreset = vi.fn();
    const buttonNode = {
      id: 'b1',
      type: 'button',
      name: 'Save',
      props: { 'background-color': '#7b6cf6', color: '#ffffff' },
      children: [],
    } as never;
    render(
      <TokenPanel
        bare
        groups={groups}
        onUpsert={vi.fn()}
        onRemove={vi.fn()}
        usages={usages}
        presets={[
          {
            id: 'btn-primary',
            name: 'Primary button',
            elementType: 'button',
            props: { 'background-color': '#7b6cf6' },
          },
          {
            id: 'card-surface',
            name: 'Card surface',
            elementType: 'section',
            props: { 'background-color': '#ffffff' },
          },
        ]}
        presetUses={new Map([['btn-primary', 2]])}
        selectedNode={buttonNode}
        onApplyPreset={onApplyPreset}
        onCreatePreset={onCreatePreset}
      />,
    );
    expect(screen.getByText(/2 uses/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Apply preset Primary button' }));
    expect(onApplyPreset).toHaveBeenCalledWith('btn-primary');
    expect(
      (screen.getByRole('button', { name: 'Apply preset Card surface' }) as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /New preset from selected/ }));
    fireEvent.change(screen.getByLabelText('Preset name'), { target: { value: 'Brand button' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create preset' }));
    expect(onCreatePreset).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Brand button',
        elementType: 'button',
        props: expect.objectContaining({ 'background-color': '#7b6cf6' }),
      }),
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
