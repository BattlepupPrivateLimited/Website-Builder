import { describe, expect, it } from 'vitest';
import { parsePage, serializePage } from './serialize';
import type { PageFile, SceneNode } from './types';

/**
 * SPEC-0006 R19: inline formatting is stored as nested phrasing nodes under
 * text containers. The scene-node schema already carries arbitrary nesting,
 * so the serializer contract is "round-trip unchanged".
 */
function node(type: string, props: Record<string, string>, children: SceneNode[] = []): SceneNode {
  return { id: `${type}-${Math.random().toString(36).slice(2, 6)}`, type, name: type, props, children };
}

function pageWith(root: SceneNode): PageFile {
  return { version: 1, id: 'p', name: 'P', slug: '', title: '', description: '', root };
}

describe('rich-text inline runs (SPEC-0006 R19)', () => {
  it('round-trips nested phrasing runs through the page serializer', () => {
    const paragraph = node('paragraph', { text: 'Hello ' }, [
      node('strong', { text: 'bold ' }, [node('em', { text: 'and italic' })]),
      node('link', { text: 'link', href: '#top' }),
    ]);
    const root = node('body', {}, [paragraph]);

    const parsed = parsePage(serializePage(pageWith(root))).root;

    const runs = parsed.children[0].children;
    expect(runs.map((run) => run.type)).toEqual(['strong', 'link']);
    expect(runs[0].props.text).toBe('bold ');
    expect(runs[0].children[0].type).toBe('em');
    expect(runs[0].children[0].props.text).toBe('and italic');
    expect(runs[1].props.href).toBe('#top');
  });

  it('keeps a plain text node byte-identical (no runs introduced)', () => {
    const plain = node('paragraph', { text: 'Just words' });
    const serialized = serializePage(pageWith(node('body', {}, [plain])));
    expect(serialized).not.toContain('strong');
    expect(parsePage(serialized).root.children[0]).toMatchObject({
      type: 'paragraph',
      props: { text: 'Just words' },
      children: [],
    });
  });
});
