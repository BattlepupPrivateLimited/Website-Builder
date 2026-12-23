import { describe, expect, it } from 'vitest';
import { sanitizeSnippetCss, sanitizeSnippetHtml } from './snippets';

describe('snippet HTML sanitizer (SPEC-0006 R22, ADR-0007)', () => {
  it('keeps allowlisted markup and attributes', () => {
    const { html } = sanitizeSnippetHtml('<p class="lead">Hi <strong>there</strong></p>');
    expect(html).toBe('<p class="lead">Hi <strong>there</strong></p>');
  });

  it('drops script elements with their contents', () => {
    const { html, removed } = sanitizeSnippetHtml('<p>ok</p><script>alert(1)</script>');
    expect(html).toBe('<p>ok</p>');
    expect(html).not.toContain('alert');
    expect(removed).toContain('script');
  });

  it('drops event-handler attributes', () => {
    const { html } = sanitizeSnippetHtml('<p onclick="alert(1)" onerror="x()">text</p>');
    expect(html).toBe('<p>text</p>');
    expect(html).not.toContain('onclick');
    expect(html).not.toContain('onerror');
  });

  it('drops javascript: hrefs and keeps safe ones', () => {
    expect(sanitizeSnippetHtml('<a href="javascript:alert(1)">x</a>').html).toBe('<a>x</a>');
    expect(sanitizeSnippetHtml('<a href="https://example.com">x</a>').html).toBe(
      '<a href="https://example.com">x</a>',
    );
    expect(sanitizeSnippetHtml('<a href="#top">x</a>').html).toBe('<a href="#top">x</a>');
  });

  it('drops disallowed tags and closes unbalanced allowed tags', () => {
    const { html } = sanitizeSnippetHtml('<iframe src="x"></iframe><em>open');
    expect(html).toBe('<em>open</em>');
  });

  it('escapes text and stray angle brackets', () => {
    expect(sanitizeSnippetHtml('a < b & c').html).toBe('a &lt; b &amp; c');
  });
});

describe('snippet CSS sanitizer (ADR-0007)', () => {
  it('keeps a plain declaration list', () => {
    expect(sanitizeSnippetCss('color: red; padding: 4px 8px').css).toBe('color: red; padding: 4px 8px');
  });

  it('strips resource loads, imports and expressions', () => {
    const { css, removed } = sanitizeSnippetCss(
      'color: blue; background: url(https://evil.test/x); width: expression(alert(1)); @import "x";',
    );
    expect(css).toBe('color: blue');
    expect(removed.length).toBeGreaterThanOrEqual(3);
  });

  it('rejects selectors and at-rules', () => {
    expect(sanitizeSnippetCss('body { color: red }').css).toBe('');
  });
});
