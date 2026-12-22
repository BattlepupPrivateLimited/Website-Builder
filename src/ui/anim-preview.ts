import type { AnimationClip } from '../core/animations';

export interface AnimSample {
  clip: AnimationClip;
  time: number;
}

export interface AnimPreviewStore {
  get(): AnimSample | null;
  set(clip: AnimationClip | null, time: number): void;
  subscribe(listener: () => void): () => void;
}

/**
 * External store for the animation scrub/playback pose (SPEC-0008 A4).
 *
 * Playback samples at display refresh rate. Keeping the pose in React state
 * at the App level re-rendered the whole editor (hierarchy, inspector,
 * toolbar) 60 times a second; this store lets only the canvas subscribe
 * instead. `get` returns a stable reference between writes, as
 * `useSyncExternalStore` requires.
 */
export function createAnimPreviewStore(): AnimPreviewStore {
  let sample: AnimSample | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => sample,
    set(clip, time) {
      sample = clip ? { clip, time } : null;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
