import { resolveEffectiveProps, setOverride } from '../core/breakpoints';
import { resolveNodeDef } from '../core/registry';
import type { Breakpoint, PropertyValue, SceneNode } from '../core/types';

import type { AlignCell, ArrangeCommand } from './arrange-catalog';

/** Layout context of the edited node, so commands can pick the right properties. */
export interface ArrangeContext {
  /** Parent of the edited node in the effective tree. */
  parent?: SceneNode;
  /** True when the edited node is the page/component root (Body). */
  isRoot?: boolean;
}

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

// Positioning helpers live in a lighter module for the canvas drag path;
// re-exported here so existing arrange consumers keep one import site.
export { isPositionedNode, shiftPositionProps, stackOrderSwap } from './arrange-position';
