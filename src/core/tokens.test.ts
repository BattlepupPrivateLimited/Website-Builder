import { describe, expect, it } from 'vitest';
import { createComponentDef } from './components';
import { createPage, createProject } from './project';
import {
  allTokens,
  collectTokenUsages,
  countTokenRefs,
  findToken,
  formatPropertyValue,
  isTokenRef,
  removeToken,
  tokenCssVar,
  tokenRef,
  tokensToCss,
  upsertToken,
} from './tokens';
import {
  rankTokenHubs,
  tokenBlastRadius,
  tokenDependencyMap,
  tokenValueVarRefs,
  transitiveTokenAliases,
} from './token-graph';
import type { PageFile, SceneNode, TokenGroup } from './types';

const groups: TokenGroup[] = [
  {
    id: 'color',
    name: 'Color',
    tokens: [
      { id: 'color/primary', name: 'Primary', value: '#7b6cf6' },
      { id: 'color/bg', name: 'Background', value: '#ffffff', type: 'color' },
    ],
  },
  { id: 'space', name: 'Space', tokens: [{ id: 'space/sm', name: 'Small', value: '8px' }] },
];

describe('token references', () => {
  it('detects token refs and builds them', () => {
    expect(isTokenRef({ token: 'color/primary' })).toBe(true);
    expect(isTokenRef('#fff')).toBe(false);
    expect(isTokenRef({ token: 1 })).toBe(false);
    expect(isTokenRef(null)).toBe(false);
    expect(tokenRef('color/primary')).toEqual({ token: 'color/primary' });
  });

  it('maps token ids to CSS custom property names', () => {
    expect(tokenCssVar('color/primary')).toBe('--color-primary');
    expect(tokenCssVar('space/sm')).toBe('--space-sm');
    expect(tokenCssVar('type_scale/base size')).toBe('--type-scale-base-size');
  });

  it('rejects empty token refs', () => {
    expect(() => tokenRef('')).toThrow(/empty/);
    expect(isTokenRef({ token: '' })).toBe(false);
  });

  it('formats raw values as-is and refs as var()', () => {
    expect(formatPropertyValue('#fff')).toBe('#fff');
    expect(formatPropertyValue(16)).toBe('16');
    expect(formatPropertyValue(true)).toBe('true');
    expect(formatPropertyValue(tokenRef('color/primary'))).toBe('var(--color-primary)');
    expect(formatPropertyValue(undefined)).toBe('');
  });
});

describe('token groups', () => {
  it('looks up tokens across groups', () => {
    expect(findToken(groups, 'color/primary')?.value).toBe('#7b6cf6');
    expect(findToken(groups, 'nope')).toBeUndefined();
    expect(allTokens(groups).map((t) => t.id)).toEqual(['color/primary', 'color/bg', 'space/sm']);
  });

  it('upserts immutably, creating groups on demand', () => {
    const next = upsertToken(groups, 'color', { id: 'color/accent', name: 'Accent', value: '#000' });
    expect(findToken(next, 'color/accent')?.value).toBe('#000');
    expect(findToken(groups, 'color/accent')).toBeUndefined();

    const replaced = upsertToken(next, 'color', { id: 'color/primary', name: 'Primary', value: '#111' });
    expect(findToken(replaced, 'color/primary')?.value).toBe('#111');

    const newGroup = upsertToken(groups, 'radius', { id: 'radius/md', name: 'Medium', value: '8px' });
    expect(newGroup.at(-1)).toEqual({
      id: 'radius',
      name: 'radius',
      tokens: [{ id: 'radius/md', name: 'Medium', value: '8px' }],
    });
  });

  it('removes tokens and prunes emptied groups', () => {
    const next = removeToken(groups, 'space/sm');
    expect(next.map((g) => g.id)).toEqual(['color']);
    expect(findToken(next, 'space/sm')).toBeUndefined();
    expect(removeToken(groups, 'nope')).toBe(groups);
  });
});

describe('CSS export', () => {
  it('exports a :root block in group order', () => {
    expect(tokensToCss(groups)).toBe(
      ':root {\n  --color-primary: #7b6cf6;\n  --color-bg: #ffffff;\n  --space-sm: 8px;\n}',
    );
  });

  it('exports nothing when there are no tokens', () => {
    expect(tokensToCss([])).toBe('');
    expect(tokensToCss([{ id: 'x', name: 'X', tokens: [] }])).toBe('');
  });

  it('rejects upserting an id that lives in another group or collides as a CSS var', () => {
    expect(() => upsertToken(groups, 'space', { id: 'color/primary', name: 'Dup', value: '#000' })).toThrow(
      /duplicate token id/,
    );
    expect(() => upsertToken(groups, 'color', { id: 'color-primary', name: 'Collide', value: '#000' })).toThrow(
      /CSS variable collision/,
    );
  });

  it('rejects duplicate token ids', () => {
    const dup: TokenGroup[] = [
      ...groups,
      { id: 'again', name: 'Again', tokens: [{ id: 'color/primary', name: 'Dup', value: '#000' }] },
    ];
    expect(() => tokensToCss(dup)).toThrow(/duplicate token id/);
  });

  it('counts TokenRef uses across props, overrides, instance overrides and slots', () => {
    const root: SceneNode = {
      id: 'root',
      type: 'page',
      name: 'Page',
      props: { 'background-color': tokenRef('color/primary') },
      overrides: { mobile: { color: tokenRef('color/bg') } },
      children: [
        {
          id: 'inst',
          type: 'component',
          name: 'Card',
          props: {},
          children: [],
          component: {
            componentId: 'card',
            overrides: { padding: tokenRef('space/sm') },
            slots: {
              body: [
                {
                  id: 'slot-child',
                  type: 'heading',
                  name: 'H',
                  props: { color: tokenRef('color/primary') },
                  children: [],
                },
              ],
            },
          },
        },
      ],
    };
    expect(countTokenRefs([root], 'color/primary')).toBe(2);
    expect(countTokenRefs([root], 'color/bg')).toBe(1);
    expect(countTokenRefs([root], 'space/sm')).toBe(1);
    expect(countTokenRefs([root], 'missing/token')).toBe(0);
  });

  it('counts stateProps uses the old counter missed (SPEC-0007 R10 regression)', () => {
    const root: SceneNode = {
      id: 'root',
      type: 'page',
      name: 'Page',
      props: {},
      children: [],
      stateProps: { hover: { color: tokenRef('color/primary') } },
    };
    expect(countTokenRefs([root], 'color/primary')).toBe(1);
  });
});

describe('collectTokenUsages (SPEC-0007 R10)', () => {
  function bare(partial: Partial<SceneNode>): SceneNode {
    return { id: 'n', type: 'heading', name: 'N', props: {}, children: [], ...partial };
  }

  it('attributes usages to pages in order, with kinds, slots and dangling ids', () => {
    const home = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home' });
    home.root.children = [
      bare({
        id: 'h1',
        name: 'Title',
        props: { color: tokenRef('color/primary') },
        overrides: { mobile: { color: tokenRef('color/bg') } },
        stateProps: { hover: { 'background-color': tokenRef('color/primary') } },
      }),
      bare({
        id: 'inst',
        type: 'component',
        name: 'Card',
        component: {
          componentId: 'card-def',
          overrides: {
            'state:hover:color': tokenRef('color/bg'),
            padding: tokenRef('space/sm'),
          },
          slots: {
            body: [
              bare({
                id: 'slot-child',
                name: 'Slot heading',
                props: { color: tokenRef('color/primary'), 'border-color': tokenRef('color/ghost') },
              }),
            ],
          },
        },
      }),
    ];
    const about = createPage({ id: 'about', name: 'About', slug: 'about', title: 'About' });
    about.root.children = [
      bare({ id: 'p1', type: 'paragraph', name: 'Body', props: { color: tokenRef('color/primary') } }),
    ];
    const defRoot = bare({
      id: 'def-root',
      type: 'section',
      name: 'Def root',
      children: [bare({ id: 'def-title', name: 'Def title', props: { color: tokenRef('color/primary') } })],
    });
    const def = createComponentDef({ id: 'card-def', name: 'CardDef', root: defRoot });
    const project = createProject({
      id: 'p',
      name: 'Site',
      pages: [
        { id: 'home', slug: '' },
        { id: 'about', slug: 'about' },
      ],
    });
    project.components = [def];
    const pages: Record<string, PageFile> = { home, about };

    const usages = collectTokenUsages(project, pages);
    const primary = usages.get('color/primary') ?? [];
    // Page order first (home prop, home state, home slot, about) then the def root.
    expect(primary.map((e) => e.nodeId)).toEqual(['h1', 'h1', 'slot-child', 'p1', 'def-title']);
    expect(primary[0]).toMatchObject({ pageId: 'home', pageName: 'Home', kind: 'prop', property: 'color' });
    expect(primary[1]).toMatchObject({ kind: 'state-prop', state: 'hover', property: 'background-color' });
    expect(primary[2]).toMatchObject({ pageId: 'home', slotName: 'body', kind: 'prop' });
    expect(primary[3]).toMatchObject({ pageId: 'about', pageName: 'About' });
    expect(primary[4]).toMatchObject({ componentId: 'card-def', componentName: 'CardDef' });
    expect(primary[4].pageId).toBeUndefined();

    const bg = usages.get('color/bg') ?? [];
    expect(bg).toHaveLength(2);
    expect(bg[0]).toMatchObject({ kind: 'breakpoint-override', breakpointId: 'mobile', property: 'color' });
    expect(bg[1]).toMatchObject({
      kind: 'component-override',
      property: 'color',
      state: 'hover',
      nodeId: 'inst',
    });

    expect(usages.get('space/sm')).toHaveLength(1);
    expect(usages.get('space/sm')?.[0]).toMatchObject({ kind: 'component-override', property: 'padding' });
    // Dangling refs (deleted tokens) surface as keys so they stay findable.
    expect(usages.get('color/ghost')).toHaveLength(1);
  });

  it('returns an empty map for an empty project', () => {
    const project = createProject({ id: 'p', name: 'Empty', pages: [] });
    expect(collectTokenUsages(project, {}).size).toBe(0);
  });
});

describe('token dependency graph (SPEC-0007 S7)', () => {
  const chain: TokenGroup[] = [
    {
      id: 'color',
      name: 'Color',
      tokens: [
        { id: 'color/base', name: 'Base', value: '#123456' },
        { id: 'color/mid', name: 'Mid', value: 'var(--color-base)' },
        { id: 'color/leaf', name: 'Leaf', value: '1px solid var(--color-mid)' },
        { id: 'color/loop-a', name: 'Loop A', value: 'var(--color-loop-b)' },
        { id: 'color/loop-b', name: 'Loop B', value: 'var(--color-loop-a)' },
        { id: 'color/solo', name: 'Solo', value: '#fff' },
      ],
    },
  ];
  const tokens = allTokens(chain);

  it('extracts var() references and direct dependency edges', () => {
    expect(tokenValueVarRefs('1px solid var(--color-base) var( --space-sm )')).toEqual([
      '--color-base',
      '--space-sm',
    ]);
    expect(tokenValueVarRefs('#fff')).toEqual([]);
    const deps = tokenDependencyMap(tokens);
    expect(deps.get('color/mid')).toEqual(['color/base']);
    expect(deps.get('color/leaf')).toEqual(['color/mid']);
    expect(deps.has('color/base')).toBe(false);
  });

  it('computes transitive alias chains and survives cycles', () => {
    expect(transitiveTokenAliases(tokens, 'color/base')).toEqual(['color/mid', 'color/leaf']);
    expect(transitiveTokenAliases(tokens, 'color/mid')).toEqual(['color/leaf']);
    expect(transitiveTokenAliases(tokens, 'color/leaf')).toEqual([]);
    expect(transitiveTokenAliases(tokens, 'color/loop-a')).toEqual(['color/loop-b']);
    expect(transitiveTokenAliases(tokens, 'color/solo')).toEqual([]);
  });

  it('reports blast radius including alias usages and ranks hubs', () => {
    const entry = (tokenId: string, nodeId: string) => ({
      tokenId,
      nodeId,
      nodeName: nodeId,
      nodeType: 'heading',
      property: 'color',
      kind: 'prop' as const,
    });
    const usages = new Map([
      ['color/base', [entry('color/base', 'a')]],
      ['color/mid', [entry('color/mid', 'b')]],
      ['color/leaf', [entry('color/leaf', 'c'), entry('color/leaf', 'd')]],
    ]);
    const blast = tokenBlastRadius(tokens, usages, 'color/base');
    expect(blast.directEntries).toHaveLength(1);
    expect(blast.aliasIds).toEqual(['color/mid', 'color/leaf']);
    expect(blast.aliasEntries.map((e) => e.tokenId)).toEqual(['color/mid', 'color/leaf']);
    expect(blast.totalUses).toBe(4);

    const ranking = rankTokenHubs(tokens, usages);
    expect(ranking[0]).toMatchObject({
      tokenId: 'color/base',
      directUses: 1,
      aliasUses: 3,
      totalUses: 4,
    });
    expect(ranking.find((r) => r.tokenId === 'color/leaf')).toMatchObject({
      directUses: 2,
      aliasUses: 0,
      totalUses: 2,
    });
  });
});
