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

  it('edits the selected key value through the property field', () => {
    const { page, heading } = fixture();
    page.animations = [
      {
        id: 'c1',
        name: 'Intro',
        duration: 2,
        loop: false,
        autoplay: false,
        tracks: [
          {
            id: 't1',
            nodeId: heading.id,
            property: 'font-size',
            keys: [
              { at: 0, value: '20px' },
              { at: 1, value: '40px' },
            ],
          },
        ],
      },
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
    fireEvent.click(screen.getByRole('button', { name: /Key at 1 seconds/ }));
    fireEvent.change(screen.getByLabelText('Font Size'), { target: { value: '60' } });
    const next = onAnimationsChange.mock.calls.at(-1)?.[0] as AnimationClip[];
    expect(next[0].tracks[0].keys).toEqual([
      { at: 0, value: '20px' },
      { at: 1, value: '60px' },
    ]);
  });

  it('jumps the playhead to the clip bounds from the lanes', () => {
    const { page, heading } = fixture([
      { id: 'c1', name: 'Intro', duration: 2, loop: false, autoplay: false, tracks: [] },
    ]);
    const onSample = vi.fn();
    render(
      <AnimationPanel
        page={page}
        selectedNode={heading}
        onAnimationsChange={vi.fn()}
        onSample={onSample}
        onSelectNode={vi.fn()}
      />,
    );
    const lanes = screen.getByRole('group', { name: 'Animation tracks' });
    fireEvent.keyDown(lanes, { key: 'End' });
    expect(onSample).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'c1' }), 2);
    fireEvent.keyDown(lanes, { key: 'Home' });
    expect(onSample).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'c1' }), 0);
  });

  it('confirms before deleting a clip', () => {
    const { page, heading } = fixture([
      { id: 'c1', name: 'Intro', duration: 2, loop: false, autoplay: false, tracks: [] },
    ]);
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
    fireEvent.click(screen.getByRole('button', { name: 'Delete clip' }));
    expect(onAnimationsChange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Delete clip “Intro”');
    // Cancel dismisses without deleting.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onAnimationsChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete clip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    expect(onAnimationsChange).toHaveBeenCalledWith([]);
  });

  it('retimes the selected key with arrow keys (0.05s, 0.5s with Shift)', () => {
    const { page, heading } = fixture();
    const track = {
      id: 't1',
      nodeId: heading.id,
      property: 'font-size',
      keys: [
        { at: 0, value: '20px' },
        { at: 1, value: '40px' },
      ],
    };
    page.animations = [
      { id: 'c1', name: 'Intro', duration: 2, loop: false, autoplay: false, tracks: [track] },
    ];
    const onAnimationsChange = vi.fn();
    const { rerender } = render(
      <AnimationPanel
        page={page}
        selectedNode={heading}
        onAnimationsChange={onAnimationsChange}
        onSample={vi.fn()}
        onSelectNode={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Key at 1 seconds/ }));
    fireEvent.keyDown(screen.getByRole('group', { name: 'Animation tracks' }), { key: 'ArrowLeft' });
    const next = onAnimationsChange.mock.calls.at(-1)?.[0] as AnimationClip[];
    expect(next[0].tracks[0].keys.map((k) => k.at)).toEqual([0, 0.95]);

    rerender(
      <AnimationPanel
        page={{ ...page, animations: next }}
        selectedNode={heading}
        onAnimationsChange={onAnimationsChange}
        onSample={vi.fn()}
        onSelectNode={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /Key at 0.95 seconds/ })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('group', { name: 'Animation tracks' }), {
      key: 'ArrowRight',
      shiftKey: true,
    });
    const after = onAnimationsChange.mock.calls.at(-1)?.[0] as AnimationClip[];
    expect(after[0].tracks[0].keys.map((k) => k.at)).toEqual([0, 1.45]);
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
