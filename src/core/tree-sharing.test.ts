import { describe, expect, it } from 'vitest';
import { composeChrome } from './chrome';
import { expandComponentInstances } from './components';
import { createNode, updateNode } from './document';
import { createPage, createProject } from './project';

describe('canvas tree sharing', () => {
  it('keeps untouched branches by identity through chrome + instance expansion', () => {
    const edited = createNode('heading');
    const sibling = createNode('heading');
    const page = {
      ...createPage(),
      root: { ...createNode('page'), children: [edited, sibling] },
    };
    const project = createProject({ pages: [{ id: page.id, slug: '' }] });

    // An edit deep in one branch must not clone its siblings: the canvas is
    // memoized on these node identities.
    const nextRoot = updateNode(page.root, edited.id, (node) => ({ ...node, name: 'Edited' }));
    const composed = composeChrome(project, page, nextRoot, () => 'instance-id');
    const expanded = expandComponentInstances(
      composed.root,
      project.components,
      project.breakpoints,
      null,
    );

    expect(expanded.children[0]).not.toBe(edited);
    expect(expanded.children[1]).toBe(sibling);
  });
});
