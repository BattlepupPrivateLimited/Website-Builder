import type { PropertyValue, SceneNode } from '../core/types';

/**
 * Positioning helpers used by canvas drag interactions. They live apart from
 * the arrange command catalogue (arrange.ts) so first paint does not pull the
 * whole menu/command module in just to move a node.
 */

function parsePxValue(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(-?[\d.]+)px$/);
  return match ? Number(match[1]) : null;
}

/**
 * Move a positioned node by (dx, dy) in content px: adjusts whichever offset
 * prop drives each pinned anchor edge (per-edge offsets win over offset-x/y,
 * right/bottom invert the sign) and falls back to left/top px without an
 * anchor. Returns the changed props, or null when nothing can move.
 */
export function shiftPositionProps(
  props: Record<string, PropertyValue>,
  dx: number,
  dy: number,
): Record<string, PropertyValue> | null {
  const anchor = typeof props.anchor === 'string' ? props.anchor : '';
  const next: Record<string, PropertyValue> = {};
  if (!anchor || anchor === 'none') {
    const left = parsePxValue(props.left);
    const top = parsePxValue(props.top);
    if (dx !== 0 && left !== null) next.left = `${Math.round(left + dx)}px`;
    if (dy !== 0 && top !== null) next.top = `${Math.round(top + dy)}px`;
    return Object.keys(next).length > 0 ? next : null;
  }
  if (anchor === 'stretch') {
    // Preserve the stretched size while moving: write both edges explicitly.
    if (dx !== 0) {
      const left = parsePxValue(props['offset-left']) ?? parsePxValue(props['offset-x']) ?? 0;
      const right = parsePxValue(props['offset-right']) ?? parsePxValue(props['offset-x']) ?? 0;
      next['offset-left'] = `${Math.round(left + dx)}px`;
      next['offset-right'] = `${Math.round(right - dx)}px`;
    }
    if (dy !== 0) {
      const top = parsePxValue(props['offset-top']) ?? parsePxValue(props['offset-y']) ?? 0;
      const bottom = parsePxValue(props['offset-bottom']) ?? parsePxValue(props['offset-y']) ?? 0;
      next['offset-top'] = `${Math.round(top + dy)}px`;
      next['offset-bottom'] = `${Math.round(bottom - dy)}px`;
    }
    return Object.keys(next).length > 0 ? next : null;
  }
  const shiftEdge = (edge: 'left' | 'right' | 'top' | 'bottom', delta: number) => {
    const key = `offset-${edge}`;
    const explicit = parsePxValue(props[key]);
    if (explicit !== null) {
      next[key] = `${Math.round(explicit + delta)}px`;
    } else {
      const shared = edge === 'left' || edge === 'right' ? 'offset-x' : 'offset-y';
      next[shared] = `${Math.round((parsePxValue(props[shared]) ?? 0) + delta)}px`;
    }
  };
  if (dx !== 0) {
    if (anchor.endsWith('-left')) shiftEdge('left', dx);
    else if (anchor.endsWith('-right')) shiftEdge('right', -dx);
    else next['offset-x'] = `${Math.round((parsePxValue(props['offset-x']) ?? 0) + dx)}px`;
  }
  if (dy !== 0) {
    if (anchor.startsWith('top-')) shiftEdge('top', dy);
    else if (anchor.startsWith('bottom-')) shiftEdge('bottom', -dy);
    else next['offset-y'] = `${Math.round((parsePxValue(props['offset-y']) ?? 0) + dy)}px`;
  }
  return Object.keys(next).length > 0 ? next : null;
}

/**
 * True when a node is placed by the anchored/absolute positioning system
 * (an anchor is set, or position is absolute). Pass effective props so a
 * breakpoint override counts too, not just the base props.
 */
export function isPositionedNode(
  node: SceneNode,
  props: Record<string, unknown> = node.props,
): boolean {
  const position = typeof props.position === 'string' ? props.position : 'static';
  const anchor = typeof props.anchor === 'string' ? props.anchor : '';
  return anchor !== '' || position === 'absolute';
}

/**
 * New z-index pair for a stack-order swap. Equal values would otherwise
 * produce a history entry that changes nothing (no dirty state, an undo
 * step that looks like a no-op), so ties get distinct neighbours instead.
 */
export function stackOrderSwap(
  a: number,
  b: number,
  direction: 'forward' | 'backward',
): [number, number] {
  if (a !== b) return [b, a];
  return [b + (direction === 'forward' ? 1 : -1), b];
}
