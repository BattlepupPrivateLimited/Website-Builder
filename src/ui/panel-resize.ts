/** Bounds for the resizable editor side panels (px). */
export const MIN_PANEL_WIDTH = 180;
export const MAX_PANEL_WIDTH = 560;

/** Clamp a dragged panel width to the usable editor range. */
export function clampPanelWidth(width: number): number {
  if (!Number.isFinite(width)) return MIN_PANEL_WIDTH;
  return Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, Math.round(width)));
}
