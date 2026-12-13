import { describe, expect, it } from 'vitest';
import { sanitizeUrl } from './urls';
import { relativizeAssetRef } from './assets';

describe('sanitizeUrl', () => {
  it('allows relative, fragment, http(s), mailto and tel references', () => {
    expect(sanitizeUrl('assets/a.jpg')).toBe('assets/a.jpg');
    expect(sanitizeUrl('/about')).toBe('/about');
    expect(sanitizeUrl('#section')).toBe('#section');
    expect(sanitizeUrl('https://example.com/x')).toBe('https://example.com/x');
    expect(sanitizeUrl('mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(sanitizeUrl('tel:+15551234')).toBe('tel:+15551234');
  });

  it('rejects script schemes even when obfuscated', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeUrl('  JaVaScRiPt:alert(1)')).toBeNull();
    expect(sanitizeUrl('java\tscript:alert(1)')).toBeNull();
    expect(sanitizeUrl('\u0001javascript:alert(1)')).toBeNull();
    expect(sanitizeUrl('vbscript:msgbox')).toBeNull();
    expect(sanitizeUrl('blob:https://x/123')).toBeNull();
  });

  it('allows data: media only when requested', () => {
    expect(sanitizeUrl('data:image/png;base64,AAA')).toBeNull();
    expect(sanitizeUrl('data:image/png;base64,AAA', { allowDataMedia: true })).toContain('data:image/png');
    expect(sanitizeUrl('data:text/html,<script>', { allowDataMedia: true })).toBeNull();
  });
});

describe('relativizeAssetRef encoding', () => {
  it('percent-encodes #, % and spaces per segment', () => {
    expect(relativizeAssetRef('assets/my #photo%.jpg', 1)).toBe('../assets/my%20%23photo%25.jpg');
  });
});
