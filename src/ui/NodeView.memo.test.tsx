// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNode, updateNode } from '../core/document';
import { createPage, createProject } from '../core/project';
import { registerBuiltinNodes } from '../elements';
import { booleanAttributeNames } from '../render/style';
import { Viewport } from './Viewport';

/**
 * NodeView render-count probe. `booleanAttributeNames` is called exactly once
 * per NodeView render (and nowhere else in the canvas), so counting its calls
 * counts how many NodeViews actually ran their body. Memoized NodeViews that
 * bail out never call it.
 */
vi.mock('../render/style', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../render/style')>();
  return { ...actual, booleanAttributeNames: vi.fn(actual.booleanAttributeNames) };
});

registerBuiltinNodes();

describe('NodeView memoization', () => {
  afterEach(() => cleanup());

  it('re-renders only the edited path when one node changes', () => {
    const root = createNode('stack');
    const children = Array.from({ length: 100 }, (_, index) =>
      createNode('heading', { props: { text: `Item ${index}` } }),
    );
    root.children = children;
    const page = createPage();
    page.root = root;
    const project = createProject({ pages: [{ id: page.id, slug: '' }] });
    // One frame per enabled breakpoint; stable identities mirror App's props.
    const selectedIds: string[] = [];
    const onSelect = vi.fn();
    const props = {
      project,
      selectedIds,
      activeBreakpointId: project.breakpoints[0].id,
      onSelect,
      onActivateBreakpoint: vi.fn(),
    };
    const { rerender } = render(<Viewport {...props} page={page} />);

    const probe = vi.mocked(booleanAttributeNames);
    probe.mockClear();

    // Edit one leaf; every other node keeps its object identity.
    const nextRoot = updateNode(root, children[42].id, (node) => ({
      ...node,
      props: { ...node.props, text: 'Edited' },
    }));
    rerender(<Viewport {...props} page={{ ...page, root: nextRoot }} />);

    // Only the root and the edited node render, once per frame. Without
    // memoization every node in every frame renders (100+ per frame).
    const frameCount = project.breakpoints.filter((breakpoint) => breakpoint.enabled).length;
    expect(probe.mock.calls.length).toBeGreaterThan(0);
    expect(probe.mock.calls.length).toBeLessThanOrEqual(frameCount * 2);
  });
});
