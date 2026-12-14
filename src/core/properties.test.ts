import { describe, expect, it } from 'vitest';
import { cssLengthUnits, formatCssLength, parseCssLength } from './properties';
import type { PropertyDef } from './types';

const lengthProp: PropertyDef = {
  name: 'width',
  label: 'Width',
  type: 'string',
  default: 'auto',
  hint: 'css-length' as PropertyDef['hint'],
};

describe('CssLength parsing/formatting (Req 21)', () => {
  it('parses simple amounts with units', () => {
    expect(parseCssLength('24px')).toEqual({ amount: '24', unit: 'px', keyword: false, simple: true });
    expect(parseCssLength('-1.5rem')).toEqual({ amount: '-1.5', unit: 'rem', keyword: false, simple: true });
    expect(parseCssLength('50%')).toEqual({ amount: '50', unit: '%', keyword: false, simple: true });
  });

  it('preserves keywords as whole values', () => {
    expect(parseCssLength('auto')).toEqual({ amount: '', unit: 'auto', keyword: true, simple: true });
    expect(formatCssLength('anything', 'min-content')).toBe('min-content');
    expect(formatCssLength('9', 'max-content')).toBe('max-content');
  });

  it('flags freeform multi-values as non-simple (text editor fallback)', () => {
    expect(parseCssLength('12px 20px').simple).toBe(false);
    expect(parseCssLength('repeat(2, 1fr)').simple).toBe(false);
  });

  it('applies the chosen unit exactly once', () => {
    expect(formatCssLength('24', 'rem')).toBe('24rem');
    expect(formatCssLength('24px', 'em')).toBe('24em');
    expect(formatCssLength('', 'px')).toBe('');
  });

  it('offers contextual unit sets', () => {
    expect(cssLengthUnits(lengthProp).units).toContain('vw');
    expect(cssLengthUnits({ ...lengthProp, hintString: 'units:angle' }).units).toEqual(['deg']);
    expect(cssLengthUnits({ ...lengthProp, hintString: 'units:time' }).units).toEqual(['s', 'ms']);
  });
});
