import { describe, expect, it } from 'vitest';
import {
  clampDrawerHeight,
  clampPanelWidth,
  DEFAULT_DRAWER_HEIGHT,
  MAX_DRAWER_HEIGHT,
  MAX_PANEL_WIDTH,
  MIN_DRAWER_HEIGHT,
  MIN_PANEL_WIDTH,
} from './panel-resize';

describe('panel resizing', () => {
  it('clamps widths to the usable range and rounds them', () => {
    expect(clampPanelWidth(10)).toBe(MIN_PANEL_WIDTH);
    expect(clampPanelWidth(9999)).toBe(MAX_PANEL_WIDTH);
    expect(clampPanelWidth(280.6)).toBe(281);
    expect(clampPanelWidth(Number.NaN)).toBe(MIN_PANEL_WIDTH);
  });

  it('clamps drawer heights to bounds and half the viewport', () => {
    expect(clampDrawerHeight(10)).toBe(MIN_DRAWER_HEIGHT);
    expect(clampDrawerHeight(9999)).toBe(MAX_DRAWER_HEIGHT);
    expect(clampDrawerHeight(240.4)).toBe(240);
    expect(clampDrawerHeight(Number.NaN)).toBe(DEFAULT_DRAWER_HEIGHT);
    expect(clampDrawerHeight(400, 600)).toBe(300);
    expect(clampDrawerHeight(400, 240)).toBe(MIN_DRAWER_HEIGHT);
  });
});
