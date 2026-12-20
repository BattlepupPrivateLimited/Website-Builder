// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnimationClip } from '../core/animations';
import { createNode } from '../core/document';
import { createPage } from '../core/project';
import { registerBuiltinNodes } from '../elements';
import { AnimationPanel } from './AnimationPanel';

registerBuiltinNodes();

afterEach(() => cleanup());

function fixture(animations?: AnimationClip[]) {
  const heading = { ...createNode('heading'), name: 'Title' };
  const page = createPage({ name: 'Home', slug: '' });
  page.root.children = [heading];
  if (animations) page.animations = animations;
  return { page, heading };
}

describe('AnimationPanel (SPEC-0008 A4)', () => {
  it('creates a clip and fires onAnimationsChange', () => {
    const { page, heading } = fixture();
    const onAnimationsChange = vi.fn();
    render(
      <AnimationPanel
        page={page}
        selectedNode={heading}
        onAnimationsChange={onAnimationsChange}
        onSample={vi.fn()}
        onSelectNode={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /New clip/ }));
    expect(onAnimationsChange).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'Clip 1', duration: 2, loop: false, autoplay: false, tracks: [] }),
    ]);
  });

  it('adds a seeded track for the selected node and scrubs via onSample', () => {
    const clip: AnimationClip = {
      id: 'c1',
      name: 'Intro',
      duration: 2,
      loop: false,
      autoplay: false,
      tracks: [],
    };
    const { page, heading } = fixture([clip]);
    const onAnimationsChange = vi.fn();
    const onSample = vi.fn();
    render(
      <AnimationPanel
        page={page}
        selectedNode={heading}
        onAnimationsChange={onAnimationsChange}
        onSample={onSample}
        onSelectNode={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /\+ Track/ }));
    const next = onAnimationsChange.mock.calls.at(-1)?.[0] as AnimationClip[];
    expect(next[0].tracks).toHaveLength(1);
    expect(next[0].tracks[0].nodeId).toBe(heading.id);
    expect(next[0].tracks[0].keys).toHaveLength(1);

    onAnimationsChange.mockClear();
    fireEvent.change(screen.getByLabelText('Scrub timeline'), { target: { value: '0.5' } });
    expect(onSample).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }), 0.5);
  });

  it('sets and deletes a key at the playhead', () => {
    const { page, heading } = fixture();
    const track = {
      id: 't1',
      nodeId: heading.id,
      property: 'font-size',
      keys: [{ at: 0, value: (heading.props['font-size'] as string) ?? '40px' }],
    };
    const clip: AnimationClip = {
      id: 'c1',
      name: 'Intro',
      duration: 2,
      loop: false,
      autoplay: false,
      tracks: [track],
    };
    page.animations = [clip];
    const onAnimationsChange = vi.fn();
    const onSample = vi.fn();
    const onSelectNode = vi.fn();
    const { rerender } = render(
      <AnimationPanel
        page={page}
        selectedNode={heading}
        onAnimationsChange={onAnimationsChange}
        onSample={onSample}
        onSelectNode={onSelectNode}
      />,
    );
    fireEvent.change(screen.getByLabelText('Scrub timeline'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Set key at playhead/ }));
    const next = onAnimationsChange.mock.calls.at(-1)?.[0] as AnimationClip[];
    expect(next[0].tracks[0].keys.map((k) => k.at)).toEqual([0, 1]);

    // Rerender with the applied change (as App would), select the new key
    // diamond, then Delete key removes it.
    rerender(
      <AnimationPanel
        page={{ ...page, animations: next }}
        selectedNode={heading}
        onAnimationsChange={onAnimationsChange}
        onSample={onSample}
        onSelectNode={onSelectNode}
      />,
    );
    onAnimationsChange.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Key at 1 seconds/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected key' }));
    const after = onAnimationsChange.mock.calls.at(-1)?.[0] as AnimationClip[];
    expect(after[0].tracks[0].keys.map((k) => k.at)).toEqual([0]);
  });

  it('keys a selected-node property from the affordance list (A7)', () => {
    const { page, heading } = fixture();
    page.animations = [
      { id: 'c1', name: 'Intro', duration: 2, loop: false, autoplay: false, tracks: [] },
    ];
    const onAnimationsChange = vi.fn();
    render(
      <AnimationPanel
        page={page}
        selectedNode={heading}
        onAnimationsChange={onAnimationsChange}
        onSample={vi.fn()}
        onSelectNode={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Key Font Size at playhead' }));
    const next = onAnimationsChange.mock.calls.at(-1)?.[0] as AnimationClip[];
    expect(next[0].tracks).toHaveLength(1);
    expect(next[0].tracks[0]).toMatchObject({ nodeId: heading.id, property: 'font-size' });
    expect(next[0].tracks[0].keys[0].at).toBe(0);
    expect(next[0].tracks[0].keys[0].value).toBe(heading.props['font-size'] ?? expect.anything());
  });
});
