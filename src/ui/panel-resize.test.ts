import { describe, expect, it } from 'vitest';
import { clampPanelWidth, MAX_PANEL_WIDTH, MIN_PANEL_WIDTH } from './panel-resize';

describe('panel resizing', () => {
  it('clamps widths to the usable range and rounds them', () => {
    expect(clampPanelWidth(10)).toBe(MIN_PANEL_WIDTH);
    expect(clampPanelWidth(9999)).toBe(MAX_PANEL_WIDTH);
    expect(clampPanelWidth(280.6)).toBe(281);
    expect(clampPanelWidth(Number.NaN)).toBe(MIN_PANEL_WIDTH);
  });
});
