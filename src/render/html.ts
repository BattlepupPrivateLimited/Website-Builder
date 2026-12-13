import { resolveNodeDef } from '../core/registry';
import type { BuilderDocument, SceneNode } from '../core/types';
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

export function renderNodeToHtml(node: SceneNode, indent = 0): string {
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
  for (const child of node.children) inner.push(renderNodeToHtml(child, indent + 1));

  if (inner.length === 0) return `${pad}${open}></${def.tag}>`;
  return `${pad}${open}>\n${inner.join('\n')}\n${pad}</${def.tag}>`;
}

/** Export the whole document as a standalone HTML file. */
export function exportDocumentToHtml(document: BuilderDocument): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `  <title>${escapeHtml(document.name)}</title>`,
    '</head>',
    '<body style="margin: 0">',
    renderNodeToHtml(document.root, 1),
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
