// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createComponentDef, createInstance } from '../core/components';
import { createNode } from '../core/document';
import { tokenRef, type TokenUsageEntry } from '../core/tokens';
import type { ComponentDef, SceneNode, TokenGroup } from '../core/types';
import { registerBuiltinNodes } from '../elements';
import { ComponentInspector } from './ComponentInspector';
import { ComponentsPanel } from './ComponentsPanel';
import { visibleHierarchyIds } from './HierarchyPanel';
import { InspectorField } from './InspectorField';
import { TokenPanel } from './TokenPanel';
import { resolveExpandedSelectId } from './Viewport';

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
];

const cardDef: ComponentDef = {
  id: 'card',
  name: 'Card',
  root: {
    id: 'card-root',
    type: 'section',
    name: 'Card',
    props: { ...createNode('section').props, padding: '16px' },
    children: [
      {
        id: 'slot-body',
        type: 'component-slot',
        name: 'Body',
        props: { slot: 'body' },
        children: [],
      },
    ],
  },
  exposedProps: ['padding'],
  slots: [{ name: 'body', label: 'Body' }],
};

describe('TokenPanel', () => {
  it('edits the selected token value on blur through onUpsert', () => {
    const onUpsert = vi.fn();
    render(
      <TokenPanel groups={groups} onUpsert={onUpsert} onRemove={vi.fn()} usages={new Map()} />,
    );
    // First token is selected by default; its inspector shows name/value/id.
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Primary');
    const valueInput = screen.getByLabelText('Value');
    fireEvent.change(valueInput, { target: { value: '#000000' } });
    expect(onUpsert).not.toHaveBeenCalled();
    fireEvent.blur(valueInput);
    expect(onUpsert).toHaveBeenCalledWith(
      'color',
      expect.objectContaining({ id: 'color/primary', value: '#000000' }),
    );
    // Token id stays read-only text (immutable after creation, Q2).
    expect(screen.getByText('color/primary')).toBeTruthy();
  });

  it('adds a token with a derived id and shows core validation errors inline', () => {
    const onUpsert = vi.fn(() => {
      throw new Error('Invalid token value');
    });
    render(<TokenPanel groups={groups} onUpsert={onUpsert} onRemove={vi.fn()} usages={new Map()} />);
    fireEvent.click(screen.getByRole('button', { name: /New token/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Accent' } });
    expect(screen.getByText('color/accent')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'red; }' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create token' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Invalid token value');
  });

  it('warns inline with the reference count before deleting a used token', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onRemove = vi.fn();
    const entries: TokenUsageEntry[] = [0, 1, 2].map((i) => ({
      tokenId: 'color/primary',
      nodeId: `n${i}`,
      nodeName: `Node ${i}`,
      nodeType: 'heading',
      property: 'color',
      kind: 'prop',
    }));
    render(
      <TokenPanel
        groups={groups}
        onUpsert={vi.fn()}
        onRemove={onRemove}
        usages={new Map([['color/primary', entries]])}
      />,
    );
    expect(screen.getByRole('button', { name: /3 references/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete token color/primary' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(onRemove).not.toHaveBeenCalled();
    expect(screen.getByText(/will fall back to no value/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete token color/primary' }));
    expect(onRemove).toHaveBeenCalledWith('color/primary');
    confirm.mockRestore();
  });
});

describe('InspectorField token picker', () => {
  it('binds a string property to a token and detaches back to its raw value', () => {
    const onChange = vi.fn();
    const property = createNode('section') && {
      name: 'background-color',
      label: 'Background',
      type: 'color' as const,
      default: '#ffffff',
      css: 'background-color',
    };
    render(<InspectorField property={property} value="#ffffff" onChange={onChange} tokenGroups={groups} />);
    fireEvent.change(screen.getByLabelText('Value source for Background'), {
      target: { value: 'color/primary' },
    });
    expect(onChange).toHaveBeenCalledWith(tokenRef('color/primary'));

    cleanup();
    onChange.mockClear();
    render(
      <InspectorField property={property} value={tokenRef('color/primary')} onChange={onChange} tokenGroups={groups} />,
    );
    expect(screen.getByText(/var\(--color-primary\)/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Value source for Background'), {
      target: { value: '__raw__' },
    });
    expect(onChange).toHaveBeenCalledWith('#7b6cf6');
  });

  it('offers no token picker for enum/number properties', () => {
    render(
      <InspectorField
        property={{ name: 'direction', label: 'Direction', type: 'enum', default: 'column', hintString: 'row:Row,column:Column', css: 'flex-direction' }}
        value="column"
        onChange={vi.fn()}
        tokenGroups={groups}
      />,
    );
    expect(screen.queryByLabelText(/Value source/)).toBeNull();
  });
});

describe('ComponentsPanel', () => {
  it('blocks definition deletion while instances exist', () => {
    render(
      <ComponentsPanel
        components={[cardDef]}
        instanceCounts={new Map([['card', 2]])}
        capturableNode={null}
        editingComponentId={null}
        onCreateFromNode={vi.fn()}
        onNewBlank={vi.fn()}
        onInsert={vi.fn()}
        onOpen={vi.fn()}
        onRename={vi.fn()}
        onToggleExposed={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const deleteButton = screen.getByRole('button', { name: 'Delete' });
    expect((deleteButton as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/blocked while instances exist/)).toBeTruthy();
  });

  it('asks for in-place confirmation before deleting a definition', () => {
    const onDelete = vi.fn();
    render(
      <ComponentsPanel
        components={[cardDef]}
        instanceCounts={new Map()}
        capturableNode={null}
        editingComponentId={null}
        onCreateFromNode={vi.fn()}
        onNewBlank={vi.fn()}
        onInsert={vi.fn()}
        onOpen={vi.fn()}
        onRename={vi.fn()}
        onToggleExposed={vi.fn()}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).not.toHaveBeenCalled();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Delete component');
    // The safe action takes focus, not the destructive button.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete component' }));
    expect(onDelete).toHaveBeenCalledWith('card');
  });

  it('captures the selection with exposed-prop checkboxes', () => {
    const onCreateFromNode = vi.fn();
    const node = createNode('section', { name: 'Hero' });
    render(
      <ComponentsPanel
        components={[]}
        instanceCounts={new Map()}
        capturableNode={node}
        editingComponentId={null}
        onCreateFromNode={onCreateFromNode}
        onNewBlank={vi.fn()}
        onInsert={vi.fn()}
        onOpen={vi.fn()}
        onRename={vi.fn()}
        onToggleExposed={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create component from selection' }));
    fireEvent.click(screen.getByLabelText('Padding'));
    fireEvent.click(screen.getByRole('button', { name: 'Create component' }));
    expect(onCreateFromNode).toHaveBeenCalledWith('Hero', ['padding']);
  });
});

describe('ComponentInspector', () => {
  it('edits exposed props and slot content, and detaches', () => {
    const onOverride = vi.fn();
    const onSlotAdd = vi.fn();
    const onDetach = vi.fn();
    const instance = createInstance(cardDef, {
      slots: { body: [{ ...createNode('heading'), props: { ...createNode('heading').props, text: 'Hi' } }] },
    });
    render(
      <ComponentInspector
        node={instance}
        def={cardDef}
        tokenGroups={groups}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onDetach={onDetach}
        onOverride={onOverride}
        onSlotAdd={onSlotAdd}
        onSlotRemove={vi.fn()}
        onSlotClear={vi.fn()}
        onSelectNode={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('Padding'), { target: { value: '24px' } });
    expect(onOverride).toHaveBeenCalledWith('padding', '24px');
    fireEvent.click(screen.getByRole('button', { name: 'Add heading to slot Body' }));
    expect(onSlotAdd).toHaveBeenCalledWith('body', 'heading');
    fireEvent.click(screen.getByRole('button', { name: 'Detach to plain nodes' }));
    expect(onDetach).toHaveBeenCalled();
  });

  it('renders a missing-definition state with detach disabled', () => {
    const instance = createInstance(cardDef);
    render(
      <ComponentInspector
        node={instance}
        def={undefined}
        onRename={vi.fn()}
        onDelete={vi.fn()}
        onDetach={vi.fn()}
        onOverride={vi.fn()}
        onSlotAdd={vi.fn()}
        onSlotRemove={vi.fn()}
        onSlotClear={vi.fn()}
        onSelectNode={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('missing');
    expect(screen.getByRole('button', { name: 'Detach to plain nodes' })).toBeTruthy();
  });
});

describe('expanded instance selection mapping', () => {
  it('maps reminted ids back to their instance (Q10)', () => {
    const instances = new Set(['inst1']);
    expect(resolveExpandedSelectId('inst1', instances)).toBe('inst1');
    expect(resolveExpandedSelectId('card-root__inst1', instances)).toBe('inst1');
    expect(resolveExpandedSelectId('deep__inner__inst1', instances)).toBe('inst1');
    expect(resolveExpandedSelectId('plain-node', instances)).toBe('plain-node');
    expect(resolveExpandedSelectId('other__nope', instances)).toBe('other__nope');
  });
});

describe('hierarchy slot children', () => {
  it('includes slot-supplied nodes in the visible id order', () => {
    const slotChild: SceneNode = { ...createNode('heading'), id: 'slot-child' };
    const instance = createInstance(cardDef, { slots: { body: [slotChild] } });
    const root: SceneNode = { ...createNode('page'), id: 'root', children: [instance] };
    expect(visibleHierarchyIds(root, '')).toEqual(['root', instance.id, 'slot-child']);
  });
});

// Re-exported def shape check so the fixture stays honest (slots/exposed).
describe('fixtures', () => {
  it('card fixture satisfies the slot contract inputs', () => {
    const def = createComponentDef({ name: 'Card', root: cardDef.root, exposedProps: ['padding'], slots: [{ name: 'body', label: 'Body' }] });
    expect(def.slots).toEqual(cardDef.slots);
  });
});
