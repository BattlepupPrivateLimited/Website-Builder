import { formatPropertyValue } from './tokens';
import type { PropertyValue, SceneNode } from './types';

/**
 * Radial container placement (SPEC-0008 A2): children sit on a ring around
 * the container centre. One pure computation shared by the canvas
 * (NodeView) and the site exporter (expandPage style levels) so both
 * surfaces agree exactly — CSS trig in `calc()` does the geometry, the
 * browser does the rest. Angles are degrees, clockwise from the top
 * (start −90°), matching screen coordinates (sin positive = down).
 */

export interface RadialInput {
  /** Ring radius as a CSS length, e.g. '120px' or a var(--token) ref. */
  radius: string;
  startAngle: number;
  /** Degrees swept. 360 wraps seamlessly; <360 distributes inclusively. */
  sweep: number;
  orientation: 'upright' | 'tangent';
}

export const RADIAL_DEFAULTS: RadialInput = {
  radius: '120px',
  startAngle: -90,
  sweep: 360,
  orientation: 'upright',
};

function numberProp(props: Record<string, PropertyValue>, name: string, fallback: number): number {
  const value = props[name];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/** Container radial inputs from effective props, with spec defaults. */
export function radialInputFrom(props: Record<string, PropertyValue>): RadialInput {
  const radiusValue = props['radial-radius'];
  const radius =
    radiusValue !== undefined && radiusValue !== '' ? formatPropertyValue(radiusValue) : RADIAL_DEFAULTS.radius;
  return {
    radius: radius || RADIAL_DEFAULTS.radius,
    startAngle: numberProp(props, 'radial-start-angle', RADIAL_DEFAULTS.startAngle),
    sweep: numberProp(props, 'radial-sweep', RADIAL_DEFAULTS.sweep),
    orientation: props['radial-orientation'] === 'tangent' ? 'tangent' : 'upright',
  };
}

/** A node acts as a radial container by type or by `display: radial`. */
export function isRadialContainer(node: SceneNode, effectiveProps: Record<string, PropertyValue>): boolean {
  return node.type === 'radial' || effectiveProps.display === 'radial';
}

function fmtAngle(angle: number): string {
  return String(Math.round(angle * 100) / 100);
}

/** Ring angle for sibling `index` of `count` (pseudo nodes excluded by callers). */
export function radialAngle(index: number, count: number, startAngle: number, sweep: number): number {
  if (count <= 1) return startAngle;
  const step = sweep >= 360 ? 360 / count : sweep / (count - 1);
  return startAngle + index * step;
}

/**
 * Declarations placing one child on the ring: absolutely positioned at the
 * container centre offset by (r·cos θ, r·sin θ), centred on itself, and
 * counter-rotated (`upright`) or rotated along the ring (`tangent`).
 * Callers compose any authored child transform after this one.
 */
export function radialChildDeclarations(
  index: number,
  count: number,
  input: RadialInput,
): Record<string, string> {
  const angle = radialAngle(index, count, input.startAngle, input.sweep);
  const degrees = fmtAngle(angle);
  const transform =
    input.orientation === 'tangent'
      ? `translate(-50%, -50%) rotate(${fmtAngle(angle + 90)}deg)`
      : 'translate(-50%, -50%)';
  return {
    position: 'absolute',
    left: `calc(50% + (${input.radius} * cos(${degrees}deg)))`,
    top: `calc(50% + (${input.radius} * sin(${degrees}deg)))`,
    transform,
  };
}
