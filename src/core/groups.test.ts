import { describe, expect, it } from 'vitest';
import { collectConnections } from './connections';
import { collectGroups, parseGroupsInput, uniqueNameCollisions } from './groups';
import { parsePage, serializePage } from './serialize';
import type { SceneNode } from './types';

function node(partial: Partial<SceneNode>): SceneNode {
  return { id: 'n', type: 'heading', name: 'Node', props: {}, children: [], ...partial };
}

describe('editor groups (SPEC-0008 G5)', () => {
  it('parses comma input with trim + dedupe', () => {
    expect(parseGroupsInput(' nav, primary ,,nav, footer ')).toEqual(['nav', 'primary', 'footer']);
    expect(parseGroupsInput('')).toEqual([]);
  });

  it('collects groups across children and slot children, sorted by name', () => {
    const root = node({
      id: 'root',
      editor: { groups: ['shell'] },
      children: [
        node({ id: 'a', editor: { groups: ['nav', 'primary'] } }),
        node({
          id: 'inst',
          type: 'component',
          component: {
            componentId: 'card',
            slots: { body: [node({ id: 'slot-child', editor: { groups: ['nav'] } })] },
          },
        }),
      ],
    });
    expect(collectGroups(root)).toEqual([
      { name: 'nav', count: 2, nodeIds: ['a', 'slot-child'] },
      { name: 'primary', count: 1, nodeIds: ['a'] },
      { name: 'shell', count: 1, nodeIds: ['root'] },
    ]);
  });

  it('round-trips editor groups + uniqueName through serialize and rejects malformed', () => {
    const page = node({
      id: 'p',
      type: 'page',
      name: 'P',
      editor: { groups: ['nav'], uniqueName: true },
      children: [node({ id: 'c', editor: { groups: ['x', ' x '] } })],
    });
    const parsed = parsePage(
      serializePage({ version: 1, id: 'pg', name: 'P', slug: '', title: 'P', description: '', root: page }),
    );
    expect(parsed.root.editor).toEqual({ groups: ['nav'], uniqueName: true });
    expect(parsed.root.children[0].editor?.groups).toEqual(['x']);

    const bad = JSON.parse(serializePage({ version: 1, id: 'pg', name: 'P', slug: '', title: 'P', description: '', root: page })) as Record<
      string,
      Record<string, unknown>
    >;
    (bad.root.editor as Record<string, unknown>).groups = 'nav';
    expect(() => parsePage(JSON.stringify(bad))).toThrow(/groups/);
  });
});

describe('unique names (G11)', () => {
  it('reports collisions only for unique-flagged duplicates', () => {
    const root = node({
      id: 'root',
      children: [
        node({ id: 'a', name: 'Close', editor: { uniqueName: true } }),
        node({ id: 'b', name: 'Close', editor: { uniqueName: true } }),
        node({ id: 'c', name: 'Close' }),
        node({ id: 'd', name: 'Save', editor: { uniqueName: true } }),
      ],
    });
    expect(uniqueNameCollisions(root)).toEqual(['Close']);
  });
});

describe('collectConnections (G4)', () => {
  it('flattens actions with resolved target labels in document order', () => {
    const root = node({
      id: 'root',
      children: [
        node({
          id: 'btn',
          name: 'Open',
          type: 'button',
          actions: [
            { id: 'a1', trigger: 'click', kind: 'toggle', targetId: 'panel' },
            { id: 'a2', trigger: 'click', kind: 'play-animation', targetId: 'intro' },
            { id: 'a3', trigger: 'hover', kind: 'navigate', pageId: 'about' },
          ],
        }),
        node({ id: 'panel', name: 'Panel' }),
      ],
    });
    const rows = collectConnections(
      root,
      [{ id: 'intro', name: 'Intro clip' }],
      new Map([['about', 'About page']]),
    );
    expect(rows.map((r) => [r.sourceName, r.trigger, r.kind, r.targetLabel])).toEqual([
      ['Open', 'click', 'toggle', 'Panel'],
      ['Open', 'click', 'play-animation', 'Intro clip'],
      ['Open', 'hover', 'navigate', 'About page'],
    ]);
  });
});
