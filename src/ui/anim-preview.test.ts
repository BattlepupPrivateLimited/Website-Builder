import { describe, expect, it, vi } from 'vitest';
import type { AnimationClip } from '../core/animations';
import { createAnimPreviewStore } from './anim-preview';

const clip: AnimationClip = {
  id: 'c1',
  name: 'Intro',
  duration: 2,
  loop: false,
  autoplay: false,
  tracks: [],
};

describe('anim preview store', () => {
  it('keeps a stable reference until the pose changes', () => {
    const store = createAnimPreviewStore();
    expect(store.get()).toBeNull();
    store.set(clip, 0.5);
    const first = store.get();
    expect(first).toEqual({ clip, time: 0.5 });
    expect(store.get()).toBe(first);
    store.set(clip, 0.5);
    expect(store.get()).not.toBe(first);
    store.set(null, 0);
    expect(store.get()).toBeNull();
  });

  it('notifies subscribers until they unsubscribe', () => {
    const store = createAnimPreviewStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.set(clip, 1);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.set(clip, 2);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
