// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createComponentDef } from '../core/components';
import { createNode } from '../core/document';
import { registerBuiltinNodes } from '../elements';
import { HierarchyMenus } from './HierarchyMenus';

registerBuiltinNodes();

afterEach(() => cleanup());

function setup(overrides: Partial<Parameters<typeof HierarchyMenus>[0]> = {}) {
  const card = createComponentDef({ name: 'Widget One', root: createNode('stack') });
  const props = {
    components: [card],
    instanceCounts: new Map([[card.id, 2]]),
    canCreateFromSelection: true,
    onAddElement: vi.fn(),
    onAddPreset: vi.fn(),
    onInsertComponent: vi.fn(),
    onExpandAll: vi.fn(),
    onCreateFromSelection: vi.fn(),
    onCreateBlankComponent: vi.fn(),
    onManageComponents: vi.fn(),
    ...overrides,
  };
  const result = render(<HierarchyMenus {...props} />);
  return { ...result, props, card };
}

describe('HierarchyMenus', () => {
  it('lists and inserts components from the live project list', () => {
    const { props, card, rerender } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add element or component' }));
    expect(screen.getByText('Widget One')).toBeTruthy();
    fireEvent.click(screen.getByText('Widget One'));
    expect(props.onInsertComponent).toHaveBeenCalledWith(card.id);

    const hero = createComponentDef({ name: 'Widget Two', root: createNode('stack') });
    rerender(<HierarchyMenus {...props} components={[card, hero]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add element or component' }));
    expect(screen.getByText('Widget Two')).toBeTruthy();
  });

  it('runs expand/collapse and component actions from the kebab menu', () => {
    const { props } = setup({ canCreateFromSelection: false });
    fireEvent.click(screen.getByRole('button', { name: 'Hierarchy options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Expand all' }));
    expect(props.onExpandAll).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: 'Hierarchy options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Collapse all' }));
    expect(props.onExpandAll).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'Hierarchy options' }));
    const create = screen.getByRole('menuitem', { name: 'Create component from selection' }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);

    fireEvent.click(screen.getByRole('menuitem', { name: 'New blank component' }));
    expect(props.onCreateBlankComponent).toHaveBeenCalled();
  });
});
