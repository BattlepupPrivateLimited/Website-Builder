import type { PropertyValue, SceneNode } from '../core/types';

/** Quick layout/alignment commands shared by the inspector and right-click menu. */
export type ArrangeCommand =
  | 'align-left'
  | 'align-center-h'
  | 'align-right'
  | 'align-top'
  | 'align-middle-v'
  | 'align-bottom'
  | 'justify-center'
  | 'align-center'
  | 'expand-horizontal'
  | 'expand-vertical'
  | 'maximize-horizontal'
  | 'maximize-vertical'
  | 'layout-flex-row'
  | 'layout-flex-column'
  | 'layout-grid'
  | 'layout-flow';

export type ArrangeGroup = 'align' | 'container' | 'expand' | 'layout';

export interface ArrangeAction {
  command: ArrangeCommand;
  label: string;
  /** Compact glyph used on icon buttons; the label is the accessible name. */
  icon: string;
  group: ArrangeGroup;
}

export const ARRANGE_GROUPS: { id: ArrangeGroup; label: string }[] = [
  { id: 'align', label: 'Align item' },
  { id: 'container', label: 'Container' },
  { id: 'expand', label: 'Expand' },
  { id: 'layout', label: 'Arrange as' },
];

export const ARRANGE_ACTIONS: ArrangeAction[] = [
  { command: 'align-left', label: 'Align left', icon: '⇤', group: 'align' },
  { command: 'align-center-h', label: 'Align horizontal center', icon: '↔', group: 'align' },
  { command: 'align-right', label: 'Align right', icon: '⇥', group: 'align' },
  { command: 'align-top', label: 'Align top', icon: '⇡', group: 'align' },
  { command: 'align-middle-v', label: 'Align vertical middle', icon: '↕', group: 'align' },
  { command: 'align-bottom', label: 'Align bottom', icon: '⇣', group: 'align' },
  { command: 'justify-center', label: 'Justify center', icon: '⊹', group: 'container' },
  { command: 'align-center', label: 'Align items center', icon: '⊕', group: 'container' },
  { command: 'expand-horizontal', label: 'Expand horizontal', icon: '⇹', group: 'expand' },
  { command: 'expand-vertical', label: 'Expand vertical', icon: '⇳', group: 'expand' },
  { command: 'maximize-horizontal', label: 'Maximize width', icon: '▭', group: 'expand' },
  { command: 'maximize-vertical', label: 'Maximize height', icon: '▯', group: 'expand' },
  { command: 'layout-flex-row', label: 'Arrange as flex row', icon: '⬌', group: 'layout' },
  { command: 'layout-flex-column', label: 'Arrange as flex column', icon: '⬍', group: 'layout' },
  { command: 'layout-grid', label: 'Arrange as grid', icon: '▦', group: 'layout' },
  { command: 'layout-flow', label: 'Arrange as flow (block)', icon: '☰', group: 'layout' },
];

const COMMAND_PROPS: Record<ArrangeCommand, Record<string, PropertyValue>> = {
  'align-left': { 'margin-left': '0px', 'margin-right': 'auto' },
  'align-center-h': { 'margin-left': 'auto', 'margin-right': 'auto' },
  'align-right': { 'margin-left': 'auto', 'margin-right': '0px' },
  'align-top': { 'margin-top': '0px', 'margin-bottom': 'auto' },
  'align-middle-v': { 'margin-top': 'auto', 'margin-bottom': 'auto' },
  'align-bottom': { 'margin-top': 'auto', 'margin-bottom': '0px' },
  'justify-center': { justify: 'center' },
  'align-center': { align: 'center' },
  'expand-horizontal': { 'flex-grow': 1, width: '100%' },
  'expand-vertical': { 'flex-grow': 1, height: '100%' },
  'maximize-horizontal': { width: '100%' },
  'maximize-vertical': { height: '100%' },
  'layout-flex-row': { display: 'flex', direction: 'row' },
  'layout-flex-column': { display: 'flex', direction: 'column' },
  'layout-grid': { display: 'grid', 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' },
  'layout-flow': { display: 'block' },
};

/** Apply one arrange command as a props patch on a node. */
export function applyArrange(node: SceneNode, command: ArrangeCommand): SceneNode {
  const patch = COMMAND_PROPS[command];
  const changed = Object.entries(patch).some(([name, value]) => node.props[name] !== value);
  if (!changed) return node;
  return { ...node, props: { ...node.props, ...patch } };
}

export function arrangeActionsFor(group: ArrangeGroup): ArrangeAction[] {
  return ARRANGE_ACTIONS.filter((action) => action.group === group);
}
