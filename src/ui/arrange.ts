import { resolveNodeDef } from '../core/registry';
import type { PropertyValue, SceneNode } from '../core/types';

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
