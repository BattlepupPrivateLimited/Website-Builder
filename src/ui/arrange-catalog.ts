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

export function arrangeActionsFor(group: ArrangeGroup): ArrangeAction[] {
  return ARRANGE_ACTIONS.filter((action) => action.group === group);
}
