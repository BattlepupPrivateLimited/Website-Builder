/**
 * HTML/CSS snippet sanitizer (SPEC-0006 R22, ADR-0007).
 *
 * Custom-code snippets are an escape hatch, not a trust boundary: author HTML
 * is rebuilt from an allowlist of tags and attributes, and CSS is limited to a
 * declaration list on the snippet wrapper. Canvas and export both render the
 * sanitized result, so they cannot drift.
 */

import { sanitizeUrl } from './urls';

const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 's', 'small', 'mark',
  'code', 'pre', 'kbd', 'samp', 'var', 'span', 'a', 'q', 'cite',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
  'figure', 'figcaption', 'div', 'section', 'article', 'aside',
]);

const VOID_TAGS = new Set(['br', 'hr']);

/**
 * Elements dropped together with their contents. Script/style text must never
 * surface as visible escaped text, and embedded documents are script surfaces.
 */
const DROP_CONTENT_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'template', 'svg', 'math',
  'noscript', 'textarea', 'select', 'title',
]);

const ALLOWED_ATTRS = new Set(['href', 'title', 'class']);

export interface SnippetResult {
  /** Sanitized markup, safe to inject into the canvas or export. */
  html: string;
  /** Human-readable list of what was dropped (inspector/debug only). */
  removed: string[];
}

function escapeText(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function escapeAttr(value: string): string {
  return escapeText(value).replaceAll('"', '&quot;');
}

/** Index of the `>` closing a tag starting at `start`, honoring quoted values. */
function findTagEnd(input: string, start: number): number {
  let quote: string | null = null;
  for (let i = start + 1; i < input.length; i += 1) {
    const char = input[i];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      return i;
    }
  }
  return -1;
}

const ATTR = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function parseAttrs(source: string): [string, string][] {
  const attrs: [string, string][] = [];
  for (const match of source.matchAll(ATTR)) {
    attrs.push([match[1].toLowerCase(), match[3] ?? match[4] ?? match[5] ?? '']);
  }
  return attrs;
}

/**
 * Rebuild author HTML from the allowlist. Always well-formed: unclosed allowed
 * tags are closed at the end, and a stray close tag is ignored.
 */
export function sanitizeSnippetHtml(input: string): SnippetResult {
  const removed: string[] = [];
  const out: string[] = [];
  const stack: string[] = [];
  let i = 0;

  while (i < input.length) {
    const lt = input.indexOf('<', i);
    if (lt === -1) {
      out.push(escapeText(input.slice(i)));
      break;
    }
    if (lt > i) out.push(escapeText(input.slice(i, lt)));

    if (input.startsWith('<!--', lt)) {
      const end = input.indexOf('-->', lt + 4);
      removed.push('comment');
      i = end === -1 ? input.length : end + 3;
      continue;
    }
    if (input[lt + 1] === '!' || input[lt + 1] === '?') {
      const end = input.indexOf('>', lt);
      removed.push('declaration');
      i = end === -1 ? input.length : end + 1;
      continue;
    }

    const head = /^<\/?([a-zA-Z][a-zA-Z0-9-]*)/.exec(input.slice(lt));
    if (!head) {
      out.push('&lt;');
      i = lt + 1;
      continue;
    }
    const tagEnd = findTagEnd(input, lt);
    if (tagEnd === -1) {
      out.push('&lt;');
      i = lt + 1;
      continue;
    }
    const rawName = head[1].toLowerCase();
    const closing = input[lt + 1] === '/';
    const raw = input.slice(lt, tagEnd + 1);
    i = tagEnd + 1;

    if (DROP_CONTENT_TAGS.has(rawName)) {
      removed.push(rawName);
      if (!closing) {
        const close = new RegExp(`</${rawName}\\s*>`, 'i').exec(input.slice(i));
        i = close ? i + close.index + close[0].length : input.length;
      }
      continue;
    }
    if (!ALLOWED_TAGS.has(rawName)) {
      removed.push(rawName);
      continue;
    }

    if (closing) {
      const index = stack.lastIndexOf(rawName);
      if (index === -1) continue;
      while (stack.length > index) {
        const name = stack.pop() as string;
        if (!VOID_TAGS.has(name)) out.push(`</${name}>`);
      }
      continue;
    }

    const kept: string[] = [];
    for (const [name, value] of parseAttrs(raw.slice(1 + head[1].length, raw.length - 1))) {
      if (!ALLOWED_ATTRS.has(name)) {
        removed.push(`${rawName}[${name}]`);
        continue;
      }
      if (name === 'href') {
        const safe = sanitizeUrl(value);
        if (!safe) {
          removed.push(`${rawName}[href]`);
          continue;
        }
        kept.push(`href="${escapeAttr(safe)}"`);
        continue;
      }
      kept.push(`${name}="${escapeAttr(value)}"`);
    }
    const selfClosing = VOID_TAGS.has(rawName) || /\/\s*>$/.test(raw);
    out.push(`<${rawName}${kept.length > 0 ? ` ${kept.join(' ')}` : ''}>`);
    if (!selfClosing) stack.push(rawName);
  }

  while (stack.length > 0) {
    const name = stack.pop() as string;
    if (!VOID_TAGS.has(name)) out.push(`</${name}>`);
  }
  return { html: out.join(''), removed };
}

const DANGEROUS_CSS = /url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:|-moz-binding|<\/style/i;

export interface CssSnippetResult {
  /** Sanitized declaration list, e.g. `color: red; padding: 4px`. */
  css: string;
  removed: string[];
}

/**
 * Keep only a plain declaration list. Selectors, at-rules and anything that
 * can load a resource or run code are rejected (ADR-0007).
 */
export function sanitizeSnippetCss(input: string): CssSnippetResult {
  const removed: string[] = [];
  const kept: string[] = [];
  // Split on ';' outside quotes/parentheses so `content: "a;b"` stays intact.
  const declarations: string[] = [];
  let current = '';
  let quote: string | null = null;
  let depth = 0;
  for (const char of input) {
    if (quote) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
    } else if (char === '(') {
      depth += 1;
      current += char;
    } else if (char === ')') {
      depth = Math.max(0, depth - 1);
      current += char;
    } else if (char === ';' && depth === 0) {
      declarations.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current.trim()) declarations.push(current);

  for (const declaration of declarations) {
    const colon = declaration.indexOf(':');
    if (colon === -1) {
      if (declaration.trim()) removed.push(declaration.trim().slice(0, 40));
      continue;
    }
    const name = declaration.slice(0, colon).trim();
    const value = declaration.slice(colon + 1).trim();
    if (!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(name) || value === '' || DANGEROUS_CSS.test(value) || DANGEROUS_CSS.test(name)) {
      removed.push(declaration.trim().slice(0, 40));
      continue;
    }
    kept.push(`${name}: ${value}`);
  }
  return { css: kept.join('; '), removed };
}
