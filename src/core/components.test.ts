import { describe, expect, it } from 'vitest';
import { DEFAULT_BREAKPOINTS } from './breakpoints';
import {
  addComponentDef,
  COMPONENT_SLOT_TYPE,
  createComponentDef,
  createComponentDefFromNode,
  createInstance,
  detachInstance,
  expandComponentInstance,
  expandComponentInstances,
  exposedPathKey,
  findComponentDef,
  findInstances,
  parseExposedPath,
  removeInstanceOverrides,
  resolveExposedNode,
  setInstanceOverride,
  setInstanceSlot,
  slotsFromRoot,
  syncSlotsFromRoot,
  upsertComponentDef,
} from './components';
import { createProject } from './project';
import { parsePage, serializePage } from './serialize';
import type { ComponentDef, PageFile, SceneNode } from './types';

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
    const orphan = { ...createInstance(cardDef), component: { componentId: 'missing' } };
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

describe('review regressions: slots, cycles and ids', () => {
  it('an explicitly empty slot clears the placeholder default content', () => {
    const expanded = expandComponentInstance(createInstance(cardDef, { slots: { body: [] } }), cardDef);
    expect(expanded.children).toEqual([]);
  });

  it('allows the same component nested through supplied slot content (not a cycle)', () => {
    const inner = createInstance(cardDef, { slots: { body: [heading('inner-text', 'Inner')] } });
    const outer = createInstance(cardDef, { slots: { body: [inner] } });
    const expanded = expandComponentInstance(outer, cardDef);
    expect(expanded.children[0].type).toBe('stack');
    expect(expanded.children[0].children[0].props.text).toBe('Inner');
  });

  it('rejects slot contract mismatches at definition creation', () => {
    expect(() =>
      createComponentDef({ id: 'bad', name: 'Bad', root: heading('r', 'x'), slots: [{ name: 'body', label: 'Body' }] }),
    ).toThrow(/no placeholder/);
    expect(() => createComponentDef({ id: 'bad2', name: 'Bad2', root: cardDef.root })).toThrow(/not declared/);
  });

  it('rejects supplied slots with no placeholder instead of silently dropping them', () => {
    const instance = { ...createInstance(cardDef), component: { componentId: 'card', slots: { nope: [heading('h', 'x')] } } };
    expect(() => expandComponentInstance(instance, cardDef)).toThrow(/unknown slot/);
  });

  it('rejects direct children on an instance instead of dropping them', () => {
    const instance = { ...createInstance(cardDef), children: [heading('h', 'x')] };
    expect(() => expandComponentInstance(instance, cardDef)).toThrow(/through named slots/);
  });

  it('remints definition ids per instance so expanded trees stay unique', () => {
    const page: SceneNode = {
      id: 'page',
      type: 'page',
      name: 'Page',
      props: {},
      children: [createInstance(cardDef), createInstance(cardDef)],
    };
    const expanded = expandComponentInstances(page, [cardDef]);
    const ids = expanded.children.flatMap((c) => [c.id, ...c.children.map((cc) => cc.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(expanded.children[0].id).not.toBe(expanded.children[1].id);
  });
});

describe('subscene authoring helpers (SPEC-0002)', () => {
  it('derives slots from placeholders, preserving labels and deduping', () => {
    const root: SceneNode = {
      id: 'r',
      type: 'stack',
      name: 'R',
      props: {},
      children: [
        { id: 's1', type: COMPONENT_SLOT_TYPE, name: 'Body', props: { slot: 'body' }, children: [] },
        { id: 's2', type: COMPONENT_SLOT_TYPE, name: 'Foot', props: { slot: 'foot' }, children: [] },
        { id: 's3', type: COMPONENT_SLOT_TYPE, name: 'Body again', props: { slot: 'body' }, children: [] },
      ],
    };
    expect(slotsFromRoot(root, [{ name: 'body', label: 'Main body' }])).toEqual([
      { name: 'body', label: 'Main body' },
      { name: 'foot', label: 'foot' },
    ]);
  });

  it('syncs a definition slots to its root, returning the same object when unchanged', () => {
    const stale: ComponentDef = { ...cardDef, slots: [{ name: 'gone', label: 'Gone' }] };
    const synced = syncSlotsFromRoot(stale);
    // 'gone' is dropped; 'body' is new to this def, so its label defaults to the name.
    expect(synced.slots).toEqual([{ name: 'body', label: 'body' }]);
    expect(syncSlotsFromRoot(cardDef)).toBe(cardDef);
  });

  it('captures a node as a definition with auto-declared slots', () => {
    const node: SceneNode = {
      ...cardDef.root,
      children: cardDef.root.children,
    };
    const def = createComponentDefFromNode(node, { name: 'Card 2', exposedProps: ['padding'] });
    expect(def.name).toBe('Card 2');
    expect(def.exposedProps).toEqual(['padding']);
    expect(def.slots).toEqual([{ name: 'body', label: 'body' }]);
    expect(def.root).not.toBe(node);
  });

  it('detaches an instance into plain nodes keeping id and name', () => {
    const instance = createInstance(cardDef, { name: 'My card', overrides: { padding: '4px' } });
    const detached = detachInstance(instance, cardDef);
    expect(detached.id).toBe(instance.id);
    expect(detached.name).toBe('My card');
    expect(detached.component).toBeUndefined();
    expect(detached.type).toBe('stack');
    expect(detached.props.padding).toBe('4px');
    expect(detached.children[0].props.text).toBe('Default body');
  });

  it('finds instances across pages and strips un-exposed overrides', () => {
    const page: SceneNode = {
      id: 'page',
      type: 'page',
      name: 'Page',
      props: {},
      children: [
        createInstance(cardDef, { overrides: { padding: '8px' } }),
        {
          id: 'wrap',
          type: 'stack',
          name: 'Wrap',
          props: {},
          children: [createInstance(cardDef, { overrides: { padding: '2px' } }), createInstance(cardDef)],
        },
      ],
    };
    expect(findInstances(page, 'card')).toHaveLength(3);
    expect(findInstances(page, 'other')).toEqual([]);
    const stripped = removeInstanceOverrides(page, 'card', 'padding');
    const instances = findInstances(stripped, 'card');
    expect(instances).toHaveLength(3);
    for (const instance of instances) expect(instance.component?.overrides).toBeUndefined();
    // Input untouched.
    expect(findInstances(page, 'card')[0].component?.overrides).toEqual({ padding: '8px' });
    // No-op returns the input tree.
    expect(removeInstanceOverrides(page, 'missing', 'padding')).toBe(page);
  });
});

describe('deep component exposing (SPEC-0006 R21)', () => {
  const deepDef: ComponentDef = {
    id: 'deep',
    name: 'Deep',
    root: {
      id: 'deep-root',
      type: 'stack',
      name: 'Root',
      props: { padding: '0px' },
      children: [
        {
          id: 'deep-card',
          type: 'stack',
          name: 'Card',
          props: { 'background-color': '#fff' },
          children: [heading('deep-title', 'Hi')],
        },
      ],
    },
    exposedProps: [
      'padding',
      exposedPathKey(['deep-card'], 'background-color'),
      exposedPathKey(['deep-card', 'deep-title'], 'text'),
    ],
    slots: [],
  };

  it('parses and resolves id paths', () => {
    const key = exposedPathKey(['a', 'b'], 'text');
    expect(key).toBe('root.a.b.text');
    expect(parseExposedPath(key)).toEqual({ nodeIds: ['a', 'b'], property: 'text' });
    expect(parseExposedPath('padding')).toBeNull();
    expect(parseExposedPath('state:hover:color')).toBeNull();
    expect(resolveExposedNode(deepDef.root, ['deep-card', 'deep-title'])?.id).toBe('deep-title');
    expect(resolveExposedNode(deepDef.root, ['missing'])).toBeUndefined();
  });

  it('applies nested overrides while flat root keys keep working', () => {
    const instance = createInstance(deepDef, {
      overrides: {
        padding: '8px',
        [exposedPathKey(['deep-card'], 'background-color')]: '#000',
        [exposedPathKey(['deep-card', 'deep-title'], 'text')]: 'Changed',
      },
    });
    const expanded = expandComponentInstance(instance, deepDef);
    expect(expanded.props.padding).toBe('8px');
    expect(expanded.children[0].props['background-color']).toBe('#000');
    expect(expanded.children[0].children[0].props.text).toBe('Changed');
  });

  it('ignores a stale path (reparented node) without breaking the instance', () => {
    const def: ComponentDef = { ...deepDef, exposedProps: [exposedPathKey(['gone'], 'text')] };
    const instance = createInstance(def, {
      overrides: { [exposedPathKey(['gone'], 'text')]: 'orphan' },
    });
    expect(() => expandComponentInstance(instance, def)).not.toThrow();
  });

  it('allows instance-added children only when the instance opts in', () => {
    const extra = heading('extra', 'Extra');
    const blocked = createInstance(deepDef);
    blocked.children = [extra];
    expect(() => expandComponentInstance(blocked, deepDef)).toThrow(/direct children/);

    const allowed = createInstance(deepDef, { allowChildren: true });
    allowed.children = [extra];
    const expanded = expandComponentInstance(allowed, deepDef);
    expect(expanded.children.some((child) => child.props.text === 'Extra')).toBe(true);
  });

  it('round-trips allowChildren and deep override keys through the page format', () => {
    const instance = createInstance(deepDef, {
      allowChildren: true,
      overrides: { [exposedPathKey(['deep-card'], 'background-color')]: '#123456' },
    });
    instance.children = [heading('extra', 'Extra')];
    const page: PageFile = {
      version: 1,
      id: 'p',
      name: 'P',
      slug: '',
      title: '',
      description: '',
      root: { id: 'body', type: 'body', name: 'Body', props: {}, children: [instance] },
    };
    const parsed = parsePage(serializePage(page)).root.children[0];
    expect(parsed.component?.allowChildren).toBe(true);
    expect(parsed.component?.overrides).toEqual({
      [exposedPathKey(['deep-card'], 'background-color')]: '#123456',
    });
    expect(parsed.children[0].props.text).toBe('Extra');
  });
});
