import { describe, expect, it } from 'vitest';
import { DEFAULT_BREAKPOINTS } from './breakpoints';
import {
  addComponentDef,
  COMPONENT_SLOT_TYPE,
  createComponentDef,
  createInstance,
  expandComponentInstance,
  expandComponentInstances,
  findComponentDef,
  setInstanceOverride,
  setInstanceSlot,
  upsertComponentDef,
} from './components';
import { createProject } from './project';
import type { ComponentDef, SceneNode } from './types';

function heading(id: string, text: string): SceneNode {
  return { id, type: 'heading', name: 'Heading', props: { text }, children: [] };
}

const cardDef: ComponentDef = {
  id: 'card',
  name: 'Card',
  root: {
    id: 'card-root',
    type: 'stack',
    name: 'Card',
    props: { padding: '16px', 'background-color': '#fff' },
    children: [
      { id: 'slot-body', type: COMPONENT_SLOT_TYPE, name: 'Body', props: { slot: 'body' }, children: [heading('default', 'Default body')] },
    ],
  },
  exposedProps: ['padding'],
  slots: [{ name: 'body', label: 'Body' }],
};

describe('component definitions and instances', () => {
  it('creates a definition with defaults and rejects duplicate slot names', () => {
    const def = createComponentDef({ id: 'x', name: 'X', root: heading('r', 'Hi') });
    expect(def.exposedProps).toEqual([]);
    expect(def.slots).toEqual([]);
    expect(() =>
      createComponentDef({
        id: 'y',
        name: 'Y',
        root: heading('r', 'Hi'),
        slots: [
          { name: 'a', label: 'A' },
          { name: 'a', label: 'Again' },
        ],
      }),
    ).toThrow(/duplicate slot/);
  });

  it('creates instances linked by componentId, validating overrides and slots', () => {
    const instance = createInstance(cardDef, { overrides: { padding: '8px' } });
    expect(instance.type).toBe('component');
    expect(instance.component).toEqual({ componentId: 'card', overrides: { padding: '8px' } });
    expect(instance.children).toEqual([]);

    expect(() => createInstance(cardDef, { overrides: { nope: 'x' } })).toThrow(/not exposed/);
    expect(() => createInstance(cardDef, { slots: { nope: [] } })).toThrow(/unknown slot/);
  });

  it('sets instance overrides and slots immutably', () => {
    const instance = createInstance(cardDef);
    const withSlot = setInstanceSlot(instance, 'body', [heading('h', 'Hi')]);
    expect(withSlot.component?.slots?.body).toHaveLength(1);
    expect(instance.component?.slots).toBeUndefined();
    const withOverride = setInstanceOverride(withSlot, 'padding', '4px');
    expect(withOverride.component?.overrides).toEqual({ padding: '4px' });
    expect(withSlot.component?.overrides).toBeUndefined();
  });
});

describe('component expansion', () => {
  it('applies exposed overrides to the definition root without mutating it', () => {
    const instance = createInstance(cardDef, { overrides: { padding: '8px' } });
    const expanded = expandComponentInstance(instance, cardDef);
    expect(expanded.type).toBe('stack');
    expect(expanded.props.padding).toBe('8px');
    expect(expanded.props['background-color']).toBe('#fff');
    expect(cardDef.root.props.padding).toBe('16px');
    expect(expanded).not.toBe(cardDef.root);
  });

  it('fills slots from the instance, falling back to placeholder default content', () => {
    const filled = expandComponentInstance(
      createInstance(cardDef, { slots: { body: [heading('h', 'Supplied')] } }),
      cardDef,
    );
    expect(filled.children.map((c) => c.props.text)).toEqual(['Supplied']);

    const empty = expandComponentInstance(createInstance(cardDef), cardDef);
    expect(empty.children.map((c) => c.props.text)).toEqual(['Default body']);
  });

  it('reflects definition edits when re-expanded (instances stay linked by id)', () => {
    const instance = createInstance(cardDef, { overrides: { padding: '8px' } });
    const edited: ComponentDef = {
      ...cardDef,
      root: { ...cardDef.root, props: { ...cardDef.root.props, 'background-color': '#000' } },
    };
    const expanded = expandComponentInstance(instance, edited);
    expect(expanded.props).toMatchObject({ padding: '8px', 'background-color': '#000' });
  });

  it('applies breakpoint overrides from the instance node to exposed props', () => {
    const instance = {
      ...createInstance(cardDef, { overrides: { padding: '8px' } }),
      overrides: { tablet: { padding: '24px' } },
    };
    expect(expandComponentInstance(instance, cardDef, DEFAULT_BREAKPOINTS, 'desktop').props.padding).toBe('24px');
    expect(expandComponentInstance(instance, cardDef, DEFAULT_BREAKPOINTS, 'mobile').props.padding).toBe('8px');
    expect(expandComponentInstance(instance, cardDef).props.padding).toBe('8px');
  });

  it('expands every instance in a page tree', () => {
    const page: SceneNode = {
      id: 'page',
      type: 'page',
      name: 'Page',
      props: {},
      children: [createInstance(cardDef, { overrides: { padding: '2px' } }), heading('plain', 'Plain')],
    };
    const expanded = expandComponentInstances(page, [cardDef]);
    expect(expanded.children[0].type).toBe('stack');
    expect(expanded.children[0].props.padding).toBe('2px');
    expect(expanded.children[1]).toBe(page.children[1]);
  });

  it('rejects unknown components and expansion cycles', () => {
    const orphan = createInstance(cardDef);
    orphan.component = { componentId: 'missing' };
    expect(() => expandComponentInstance(orphan, cardDef)).toThrow(/unknown component/);
    expect(() => expandComponentInstances(orphan, [])).toThrow(/unknown component/);

    const cyclic: ComponentDef = {
      id: 'loop',
      name: 'Loop',
      root: {
        id: 'loop-root',
        type: 'stack',
        name: 'Loop',
        props: {},
        children: [{ id: 'loop-inst', type: 'component', name: 'Loop', props: {}, children: [], component: { componentId: 'loop' } }],
      },
      exposedProps: [],
      slots: [],
    };
    expect(() => expandComponentInstance(createInstance(cyclic), cyclic)).toThrow(/cycle|cyclic/);
  });
});

describe('project-level component registry', () => {
  it('adds, finds and upserts definitions immutably', () => {
    const project = createProject({ name: 'P' });
    const withDef = addComponentDef(project, cardDef);
    expect(findComponentDef(withDef, 'card')).toEqual(cardDef);
    expect(project.components).toEqual([]);
    expect(() => addComponentDef(withDef, cardDef)).toThrow(/already exists/);

    const edited = { ...cardDef, name: 'Card v2' };
    const upserted = upsertComponentDef(withDef, edited);
    expect(findComponentDef(upserted, 'card')?.name).toBe('Card v2');
    expect(findComponentDef(withDef, 'card')?.name).toBe('Card');
  });
});
