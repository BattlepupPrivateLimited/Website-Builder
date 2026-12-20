import { resolveNodeDef } from './registry';
import { formatPropertyValue, isTokenRef } from './tokens';
import type {
  AnimationClip,
  AnimationEasing,
  AnimationTrack,
  PropertyDef,
  PropertyValue,
  SceneNode,
} from './types';

export type { AnimationClip, AnimationEasing, AnimationKey, AnimationTrack } from './types';

/**
 * Animation clips, sampling and validation (SPEC-0008 A3): the pure core
 * behind the timeline editor (A4) and CSS/WAAPI export (A5/A6). Modelled on
 * Godot's AnimationPlayer (named clips, tracks of timed keys, seek/speed
 * semantics) mapped onto CSS properties: a track binds one node's
 * CSS-mapped property to keyframes over clip time, interpolated like CSS
 * Animations (per-segment easing, discrete step for non-interpolables).
 */

export const ANIMATION_EASINGS: readonly AnimationEasing[] = [
  'linear',
  'ease',
  'ease-in',
  'ease-out',
  'ease-in-out',
];

const EASING_POINTS: Record<AnimationEasing, readonly [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
};

/** CSS cubic-bezier easing: solve x(t)=x for t (bisection), return y(t). */
export function cubicBezierY(x: number, points: readonly [number, number, number, number]): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const [x1, y1, x2, y2] = points;
  const curve = (t: number, a: number, b: number) =>
    3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  let lo = 0;
  let hi = 1;
  let t = x;
  for (let i = 0; i < 24; i++) {
    t = (lo + hi) / 2;
    if (curve(t, x1, x2) < x) lo = t;
    else hi = t;
  }
  return curve(t, y1, y2);
}

export function applyEasing(easing: AnimationEasing | undefined, t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  if (!easing || easing === 'linear') return clamped;
  return cubicBezierY(clamped, EASING_POINTS[easing]);
}

const NUMERIC = /^(-?\d*\.?\d+)([a-z%]*)$/i;

function parseColor(value: string): [number, number, number, number] | null {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
  if (hex) {
    const raw = hex[1];
    const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
    return [
      Number.parseInt(full.slice(0, 2), 16),
      Number.parseInt(full.slice(2, 4), 16),
      Number.parseInt(full.slice(4, 6), 16),
      1,
    ];
  }
  const rgb = /^rgba?\(([^)]+)\)$/.exec(v);
  if (rgb) {
    const parts = rgb[1].split(',').map((part) => Number.parseFloat(part));
    if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
      return [parts[0], parts[1], parts[2], parts[3] ?? 1];
    }
  }
  return null;
}

function formatNumber(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}

/**
 * Interpolate two property values at eased progress `t` in [0,1]:
 * numbers and same-unit lengths linearly, colours per-channel, everything
 * else discretely (steps at t>=1, the Godot UPDATE_DISCRETE analogue).
 */
export function interpolateValue(a: PropertyValue, b: PropertyValue, t: number): PropertyValue {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (typeof a === 'string' && typeof b === 'string') {
    const colorA = parseColor(a);
    const colorB = parseColor(b);
    if (colorA && colorB) {
      const mix = (i: number) => colorA[i] + (colorB[i] - colorA[i]) * t;
      const alpha = Math.round(mix(3) * 1000) / 1000;
      const rgb = `${Math.round(mix(0))}, ${Math.round(mix(1))}, ${Math.round(mix(2))}`;
      return alpha >= 1 ? `rgb(${rgb})` : `rgba(${rgb}, ${alpha})`;
    }
    const numA = NUMERIC.exec(a.trim());
    const numB = NUMERIC.exec(b.trim());
    if (numA && numB && numA[2].toLowerCase() === numB[2].toLowerCase()) {
      const from = Number.parseFloat(numA[1]);
      const to = Number.parseFloat(numB[1]);
      return `${formatNumber(from + (to - from) * t)}${numA[2]}`;
    }
  }
  if (isTokenRef(a) && isTokenRef(b) && a.token === b.token) return a;
  return t >= 1 ? b : a;
}

export type ValueResolver = (value: PropertyValue) => PropertyValue;

const identity: ValueResolver = (value) => value;

/** Sample one track at `time` seconds (clamped to its key range). */
export function sampleTrack(
  track: AnimationTrack,
  time: number,
  resolve: ValueResolver = identity,
): PropertyValue | undefined {
  const keys = [...track.keys].sort((x, y) => x.at - y.at);
  const first = keys[0];
  if (!first) return undefined;
  const last = keys[keys.length - 1];
  if (time <= first.at) return resolve(first.value);
  if (time >= last.at) return resolve(last.value);
  for (let i = 0; i < keys.length - 1; i++) {
    const from = keys[i];
    const to = keys[i + 1];
    if (time >= from.at && time <= to.at) {
      const span = to.at - from.at;
      const local = span <= 0 ? 1 : (time - from.at) / span;
      const eased = applyEasing(from.easing, local);
      return interpolateValue(resolve(from.value), resolve(to.value), eased);
    }
  }
  return resolve(last.value);
}

/** Sample every track of a clip targeting `nodeId` at `time` seconds. */
export function sampleClip(
  clip: AnimationClip,
  nodeId: string,
  time: number,
  resolve: ValueResolver = identity,
): Record<string, PropertyValue> {
  const out: Record<string, PropertyValue> = {};
  for (const track of clip.tracks) {
    if (track.nodeId !== nodeId) continue;
    const value = sampleTrack(track, time, resolve);
    if (value !== undefined) out[track.property] = value;
  }
  return out;
}

/** Wrap a time into the clip's loop range (editor/export playback driver). */
export function wrapClipTime(clip: AnimationClip, time: number): number {
  if (!clip.loop || clip.duration <= 0) return Math.max(0, Math.min(clip.duration, time));
  const wrapped = time % clip.duration;
  return wrapped < 0 ? wrapped + clip.duration : wrapped;
}

/** Structural validation shared by the file parser and the editor. */
export function validateAnimationClip(clip: AnimationClip): void {
  if (!clip.id.trim()) throw new Error('Animation clip must have an id.');
  if (!clip.name.trim()) throw new Error(`Animation clip "${clip.id}" must have a name.`);
  if (!Number.isFinite(clip.duration) || clip.duration <= 0) {
    throw new Error(`Animation clip "${clip.name}" must have a positive duration.`);
  }
  const trackIds = new Set<string>();
  for (const track of clip.tracks) {
    if (!track.id.trim()) throw new Error(`Animation clip "${clip.name}" has a track without an id.`);
    if (trackIds.has(track.id)) throw new Error(`Duplicate animation track id "${track.id}".`);
    trackIds.add(track.id);
    if (!track.nodeId.trim()) throw new Error(`Animation track "${track.id}" must target a node.`);
    if (!track.property.trim()) throw new Error(`Animation track "${track.id}" must name a property.`);
    if (track.keys.length === 0) throw new Error(`Animation track "${track.id}" must have at least one key.`);
    const seenAt = new Set<number>();
    for (const key of track.keys) {
      if (!Number.isFinite(key.at) || key.at < 0 || key.at > clip.duration) {
        throw new Error(`Animation key at ${key.at}s is outside clip "${clip.name}" (0–${clip.duration}s).`);
      }
      if (seenAt.has(key.at)) {
        throw new Error(`Duplicate animation key at ${key.at}s on track "${track.id}".`);
      }
      seenAt.add(key.at);
      if (key.easing !== undefined && !ANIMATION_EASINGS.includes(key.easing)) {
        throw new Error(`Unknown animation easing "${key.easing}".`);
      }
    }
  }
}

function camelizeCss(name: string): string {
  return name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

/**
 * WAAPI keyframe objects for one track (SPEC-0008 A6): offsets normalised
 * to the clip duration, properties camelCased for Element.animate(),
 * per-key easing carried on the segment-starting keyframe (WAAPI-native).
 */
export function trackKeyframes(
  track: AnimationTrack,
  cssName: string,
  duration: number,
  resolve: ValueResolver = identity,
): Array<Record<string, string | number>> {
  const keys = [...track.keys].sort((a, b) => a.at - b.at);
  return keys.map((key, index) => {
    const keyframe: Record<string, string | number> = {
      offset: duration > 0 ? key.at / duration : 0,
      [camelizeCss(cssName)]: formatPropertyValue(resolve(key.value)),
    };
    if (key.easing && index < keys.length - 1) keyframe.easing = key.easing;
    return keyframe;
  });
}

/** Properties of a node that can be keyframed (CSS-mapped, non-content). */
export function animatableProperties(node: SceneNode): PropertyDef[] {
  return resolveNodeDef(node.type).properties.filter((property) => property.css !== undefined && !property.content);
}
