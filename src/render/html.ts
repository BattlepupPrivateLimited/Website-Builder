import { expandComponentInstances } from '../core/components';
import { resolveNodeDef } from '../core/registry';
import { tokensToCss } from '../core/tokens';
import type { BuilderDocument, ComponentDef, SceneNode, TokenGroup } from '../core/types';
import { resolveAttributes, resolveContent, resolveStyle } from './style';

const VOID_TAGS = new Set(['img', 'input', 'br', 'hr', 'source']);

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replaceAll('"', '&quot;');
}

export interface ExportOptions {
  /** Project tokens, inlined as a `:root` custom-property block (SPEC-0002). */
  tokens?: readonly TokenGroup[];
  /** Component definitions; instances are expanded before rendering. */
  components?: readonly ComponentDef[];
}

export function renderNodeToHtml(node: SceneNode, indent = 0, components?: readonly ComponentDef[]): string {
  const def = resolveNodeDef(node.type);
  const pad = '  '.repeat(indent);
  const style = resolveStyle(def, node);
  const attributes = resolveAttributes(def, node);
  const content = resolveContent(def, node);

  // Resolved keys are canonical kebab-case already; this only guards any
  // legacy camelCase baseStyle keys. Custom properties (--x) are case-sensitive.
  const toKebab = (name: string) =>
    name.startsWith('--') ? name : name.replace(/([A-Z])/g, '-$1').toLowerCase();
  const styleAttr = Object.entries(style)
    .map(([name, value]) => `${toKebab(name)}: ${value};`)
    .join(' ');

  const attrs = [
    styleAttr ? `style="${escapeAttr(styleAttr)}"` : '',
    ...Object.entries(attributes).map(([name, value]) => `${name}="${escapeAttr(value)}"`),
  ]
    .filter(Boolean)
    .join(' ');

  const open = `<${def.tag}${attrs ? ` ${attrs}` : ''}`;

  if (VOID_TAGS.has(def.tag)) return `${pad}${open} />`;

  const inner: string[] = [];
  if (content) inner.push(pad + '  ' + escapeHtml(content));
  for (const child of node.children) inner.push(renderNodeToHtml(child, indent + 1, components));

  if (inner.length === 0) return `${pad}${open}></${def.tag}>`;
  return `${pad}${open}>\n${inner.join('\n')}\n${pad}</${def.tag}>`;
}

/**
 * Export the whole document as a standalone HTML file. With project options
 * (SPEC-0002 minimal M3 support), component instances are expanded and
 * tokens are inlined as a `:root` block so `var(--…)` references resolve;
 * the full multi-page export remains M4.
 */
export function exportDocumentToHtml(document: BuilderDocument, options: ExportOptions = {}): string {
  const root = options.components
    ? expandComponentInstances(document.root, options.components)
    : document.root;
  const tokenCss = options.tokens ? tokensToCss(options.tokens) : '';
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `  <title>${escapeHtml(document.name)}</title>`,
    ...(tokenCss ? ['  <style>', tokenCss, '  </style>'] : []),
    '</head>',
    '<body style="margin: 0">',
    renderNodeToHtml(root, 1, options.components),
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
