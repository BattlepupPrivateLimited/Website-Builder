import { describe, expect, it } from 'vitest';
import { resolveViewportStyles, resolveViewportUnits } from './viewport-units';

const frame = { width: 400, height: 800 };

describe('viewport units on the canvas', () => {
  it('maps vh/vw to the frame size', () => {
    expect(resolveViewportUnits('100vh', frame)).toBe('800px');
    expect(resolveViewportUnits('50vw', frame)).toBe('200px');
    expect(resolveViewportUnits('25dvh', frame)).toBe('200px');
    expect(resolveViewportUnits('10svw', frame)).toBe('40px');
  });

  it('maps vmin/vmax to the frame extremes', () => {
    expect(resolveViewportUnits('100vmin', frame)).toBe('400px');
    expect(resolveViewportUnits('100vmax', frame)).toBe('800px');
  });

  it('keeps viewport units inside larger expressions', () => {
    expect(resolveViewportUnits('calc(100vh - 20px)', frame)).toBe('calc(800px - 20px)');
    expect(resolveViewportUnits('min(50vh, 300px)', frame)).toBe('min(400px, 300px)');
  });

  it('leaves non-viewport values alone', () => {
    expect(resolveViewportUnits('100%', frame)).toBe('100%');
    expect(resolveViewportUnits('16px', frame)).toBe('16px');
    expect(resolveViewportUnits('var(--height)', frame)).toBe('var(--height)');
  });

  it('returns the same block object when nothing changes', () => {
    const style = { color: 'red', width: '100%' };
    expect(resolveViewportStyles(style, frame)).toBe(style);
    expect(resolveViewportStyles({ 'min-height': '100vh' }, frame)).toEqual({
      'min-height': '800px',
    });
  });
});
