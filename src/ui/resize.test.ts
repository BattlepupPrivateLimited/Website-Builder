import { describe, expect, it } from 'vitest';
import { resizeTarget } from './resize';

describe('flex-item resize targeting', () => {
  it('keeps width/height for block and grid parents', () => {
    expect(resizeTarget('width', 'block', 'row')).toBe('width');
    expect(resizeTarget('height', 'block', 'row')).toBe('height');
    expect(resizeTarget('width', 'grid', 'row')).toBe('width');
    expect(resizeTarget('height', 'grid', 'row')).toBe('height');
  });

  it('edits flex-basis along the main axis of a flex parent', () => {
    expect(resizeTarget('width', 'flex', 'row')).toBe('basis');
    expect(resizeTarget('height', 'flex', 'column')).toBe('basis');
    expect(resizeTarget('width', 'inline-flex', 'column-reverse')).toBe('width');
    expect(resizeTarget('height', 'inline-flex', 'row-reverse')).toBe('height');
  });

  it('keeps the plain size property on the cross axis', () => {
    expect(resizeTarget('height', 'flex', 'row')).toBe('height');
    expect(resizeTarget('width', 'flex', 'column')).toBe('width');
  });
});
