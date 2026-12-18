/** Bounds for the resizable editor side panels (px). */
export const MIN_PANEL_WIDTH = 180;
export const MAX_PANEL_WIDTH = 560;

/** Clamp a dragged panel width to the usable editor range. */
export function clampPanelWidth(width: number): number {
  if (!Number.isFinite(width)) return MIN_PANEL_WIDTH;
  return Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, Math.round(width)));
}

/** Bounds for the bottom drawer height (px) — Godot-style dock (SPEC-0007 R1). */
export const MIN_DRAWER_HEIGHT = 160;
export const MAX_DRAWER_HEIGHT = 420;
export const DEFAULT_DRAWER_HEIGHT = 240;

/**
 * Clamp a drawer height: absolute bounds, and never more than half the
 * window height so the canvas always keeps the majority of the workspace.
 */
export function clampDrawerHeight(height: number, viewportHeight?: number): number {
  if (!Number.isFinite(height)) return DEFAULT_DRAWER_HEIGHT;
  const viewportCap =
    viewportHeight !== undefined && Number.isFinite(viewportHeight) && viewportHeight > 0
      ? Math.max(MIN_DRAWER_HEIGHT, Math.floor(viewportHeight / 2))
      : MAX_DRAWER_HEIGHT;
  return Math.min(Math.min(MAX_DRAWER_HEIGHT, viewportCap), Math.max(MIN_DRAWER_HEIGHT, Math.round(height)));
}
