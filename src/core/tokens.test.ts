import { describe, expect, it } from 'vitest';
import {
  allTokens,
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
import type { SceneNode, TokenGroup } from './types';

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
});
