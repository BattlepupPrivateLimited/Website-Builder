import { resolveEffectiveProps, setOverride } from '../core/breakpoints';
import { resolveNodeDef } from '../core/registry';
import type { Breakpoint, PropertyValue, SceneNode } from '../core/types';

/** 3×3 alignment cells: vertical edge/center × horizontal edge/center. */
export type AlignCell =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'middle-center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

/** One alignment mark label per 3×3 cell, shared by both align grids. */
export const ALIGN_CELLS: { cell: AlignCell; label: string }[] = [
  { cell: 'top-left', label: 'Align top left' },
  { cell: 'top-center', label: 'Align top center' },
  { cell: 'top-right', label: 'Align top right' },
  { cell: 'middle-left', label: 'Align middle left' },
  { cell: 'middle-center', label: 'Align center' },
  { cell: 'middle-right', label: 'Align middle right' },
  { cell: 'bottom-left', label: 'Align bottom left' },
  { cell: 'bottom-center', label: 'Align bottom center' },
  { cell: 'bottom-right', label: 'Align bottom right' },
];

/** Quick layout/alignment commands shared by the inspector and right-click menu. */
export type ArrangeCommand =
  | `align-${AlignCell}`
  | 'container-justify-center'
  | 'container-align-center'
  | 'expand-horizontal'
  | 'expand-vertical'
  | 'maximize-horizontal'
  | 'maximize-vertical'
  | 'size-fill'
  | 'size-expand'
  | 'size-shrink-wrap'
  | 'layout-flex-row'
  | 'layout-flex-column'
  | 'layout-grid'
  | 'layout-radial'
  | 'layout-flow';

export type ArrangeGroup = 'align' | 'container' | 'expand' | 'layout';

export interface ArrangeAction {
  command: ArrangeCommand;
  label: string;
  /** Compact glyph; align actions draw a 3×3 mark from `cell` instead. */
  icon?: string;
  group: ArrangeGroup;
  /** Align actions: which cell of the 3×3 grid the mark sits in. */
  cell?: AlignCell;
}

/** Layout context of the edited node, so commands can pick the right properties. */
export interface ArrangeContext {
  /** Parent of the edited node in the effective tree. */
  parent?: SceneNode;
  /** True when the edited node is the page/component root (Body). */
  isRoot?: boolean;
}

export const ARRANGE_GROUPS: { id: ArrangeGroup; label: string }[] = [
  { id: 'align', label: 'Align item' },
  { id: 'container', label: 'Container' },
  { id: 'expand', label: 'Expand' },
  { id: 'layout', label: 'Arrange as' },
];

export const ARRANGE_ACTIONS: ArrangeAction[] = [
  ...ALIGN_CELLS.map(({ cell, label }): ArrangeAction => ({
    command: `align-${cell}`,
    label,
    group: 'align',
    cell,
  })),
  { command: 'container-justify-center', label: 'Justify content center', icon: '⊹', group: 'container' },
  { command: 'container-align-center', label: 'Align items center', icon: '⊕', group: 'container' },
  { command: 'expand-horizontal', label: 'Expand horizontal', icon: '⇹', group: 'expand' },
  { command: 'expand-vertical', label: 'Expand vertical', icon: '⇳', group: 'expand' },
  { command: 'maximize-horizontal', label: 'Maximize width', icon: '▭', group: 'expand' },
  { command: 'maximize-vertical', label: 'Maximize height', icon: '▯', group: 'expand' },
  { command: 'layout-flex-row', label: 'Arrange as flex row', icon: '⬌', group: 'layout' },
  { command: 'layout-flex-column', label: 'Arrange as flex column', icon: '⬍', group: 'layout' },
  { command: 'layout-grid', label: 'Arrange as grid', icon: '▦', group: 'layout' },
  { command: 'layout-radial', label: 'Arrange as radial', icon: '✻', group: 'layout' },
  { command: 'layout-flow', label: 'Arrange as flow (block)', icon: '☰', group: 'layout' },
];

/** Commands that always write the same props, regardless of context. */
const STATIC_PROPS: Partial<Record<ArrangeCommand, Record<string, PropertyValue>>> = {
  'container-justify-center': { justify: 'center' },
  'container-align-center': { align: 'center' },
  'layout-flex-row': { display: 'flex', direction: 'row' },
  'layout-flex-column': { display: 'flex', direction: 'column' },
  'layout-grid': { display: 'grid', 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
  'layout-radial': { display: 'radial' },
  'layout-flow': { display: 'block' },
};

interface ParentLayout {
  display: string;
  direction: string;
}

/** Resolve how the parent lays out its children (prop override, then def default). */
function parentLayout(parent?: SceneNode): ParentLayout {
  if (!parent) return { display: 'block', direction: 'row' };
  const def = resolveNodeDef(parent.type);
  const display =
    typeof parent.props.display === 'string' && parent.props.display !== ''
      ? parent.props.display
      : (def.baseStyle?.display ?? 'block');
  const direction =
    typeof parent.props.direction === 'string' && parent.props.direction !== ''
      ? parent.props.direction
      : (def.baseStyle?.flexDirection ?? 'row');
  return { display, direction };
}

/** Auto-margin patch for one 3×3 cell (always writes all four sides). */
function alignPatch(cell: AlignCell, parent?: SceneNode): Record<string, PropertyValue> {
  const [vertical, horizontal] = cell.split('-') as [
    'top' | 'middle' | 'bottom',
    'left' | 'center' | 'right',
  ];
  const patch: Record<string, PropertyValue> = {
    'margin-top': vertical === 'top' ? '0px' : 'auto',
    'margin-bottom': vertical === 'bottom' ? '0px' : 'auto',
    'margin-left': horizontal === 'left' ? '0px' : 'auto',
    'margin-right': horizontal === 'right' ? '0px' : 'auto',
  };
  // flex-grow consumes free space before auto margins, so a previous Expand
  // would silently defeat alignment along the parent's main axis.
  const { display } = parentLayout(parent);
  if (display.includes('flex')) patch['flex-grow'] = 0;
  return patch;
}

/** Expand/maximize patch that respects the parent's flex/grid context. */
function expandPatch(
  command: ArrangeCommand,
  context: ArrangeContext,
): Record<string, PropertyValue> {
  const vertical = command === 'expand-vertical' || command === 'maximize-vertical';
  const maximize = command.startsWith('maximize-');
  if (context.isRoot) {
    // Body has no parent to stretch against; fill the viewport instead.
    return vertical ? { 'min-height': '100vh' } : { width: '100%' };
  }
  if (maximize) {
    return vertical ? { height: '100%' } : { width: '100%' };
  }
  const { display, direction } = parentLayout(context.parent);
  if (display.includes('grid')) {
    return vertical ? { 'align-self': 'stretch' } : { 'justify-self': 'stretch' };
  }
  if (display.includes('flex')) {
    const mainIsVertical = direction.startsWith('column');
    if (vertical === mainIsVertical) return { 'flex-grow': 1 };
    // Cross axis: stretch the item instead of forcing a 100% size.
    return { 'align-self': 'stretch' };
  }
  return vertical ? { height: '100%' } : { width: '100%' };
}

function commandPatch(
  command: ArrangeCommand,
  context: ArrangeContext,
): Record<string, PropertyValue> | null {
  if (command.startsWith('align-')) {
    if (context.isRoot) return null;
    return alignPatch(command.slice('align-'.length) as AlignCell, context.parent);
  }
  if (command.startsWith('expand-') || command.startsWith('maximize-')) {
    return expandPatch(command, context);
  }
  // Godot-style sizing vocabulary (SPEC-0006 R14): ordinary flex props in one
  // undoable patch. Fill grows from zero basis and stretches cross-axis;
  // Expand grows from content size; Shrink-wraps keeps content size fixed.
  if (command === 'size-fill') {
    return { 'flex-grow': 1, 'flex-shrink': 1, 'flex-basis': '0%', 'align-self': 'stretch' };
  }
  if (command === 'size-expand') {
    return { 'flex-grow': 1, 'flex-basis': 'auto' };
  }
  if (command === 'size-shrink-wrap') {
    return { 'flex-grow': 0, 'flex-shrink': 0, 'flex-basis': 'auto' };
  }
  return STATIC_PROPS[command] ?? null;
}

/** Apply one arrange command as a props patch on a node. */
export function applyArrange(
  node: SceneNode,
  command: ArrangeCommand,
  context: ArrangeContext = {},
): SceneNode {
  const patch = commandPatch(command, context);
  if (!patch) return node;
  const changed = Object.entries(patch).some(([name, value]) => node.props[name] !== value);
  if (!changed) return node;
  return { ...node, props: { ...node.props, ...patch } };
}

export function arrangeActionsFor(group: ArrangeGroup): ArrangeAction[] {
  return ARRANGE_ACTIONS.filter((action) => action.group === group);
}

/**
 * Breakpoint-aware arrange: with a breakpoint scope active, compute the patch
 * from effective props and write changed keys as overrides so Arrange matches
 * the inspector scope selector. Base scope writes ordinary props.
 */
export function applyArrangeScoped(
  node: SceneNode,
  command: ArrangeCommand,
  context: ArrangeContext,
  breakpointId: string | null,
  breakpoints: readonly Breakpoint[],
): SceneNode {
  if (!breakpointId) return applyArrange(node, command, context);
  const effective = resolveEffectiveProps(node, breakpoints, breakpointId);
  const parent = context.parent
    ? { ...context.parent, props: resolveEffectiveProps(context.parent, breakpoints, breakpointId) }
    : undefined;
  const next = applyArrange({ ...node, props: effective }, command, { ...context, parent });
  let result = node;
  for (const [key, value] of Object.entries(next.props)) {
    if (value !== effective[key]) result = setOverride(result, breakpointId, key, value);
  }
  return result;
}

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
