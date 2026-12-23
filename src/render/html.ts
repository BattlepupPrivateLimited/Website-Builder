import { isInlineNodeType, resolveNodeDef } from '../core/registry';
import { PropertyHint, type ComponentDef, type SceneNode } from '../core/types';
import { sanitizeSnippetHtml } from '../core/snippets';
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

export function renderNodeToHtml(
  node: SceneNode,
  indent = 0,
  components?: readonly ComponentDef[],
  inline = false,
): string {
  const def = resolveNodeDef(node.type);
  const pad = '  '.repeat(indent);
  const style = resolveStyle(def, node);
  const attributes = resolveAttributes(def, node);
  const content = resolveContent(def, node);
  const contentProperty = def.properties.find((property) => property.content);
  const richContent = contentProperty?.hint === PropertyHint.RichHtml;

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

  if (VOID_TAGS.has(def.tag)) return inline ? `${open} />` : `${pad}${open} />`;

  // Mixed content (SPEC-0006 R19): parent text first, then phrasing children
  // in order, with no block whitespace between runs.
  const inlineParts: string[] = [];
  if (content) inlineParts.push(richContent ? sanitizeSnippetHtml(content).html : escapeHtml(content));
  const blockParts: string[] = [];
  for (const child of node.children) {
    if (isInlineNodeType(child.type)) inlineParts.push(renderNodeToHtml(child, 0, components, true));
    else blockParts.push(renderNodeToHtml(child, indent + 1, components));
  }
  if (inline) return `${open}>${inlineParts.join('')}${blockParts.join('')}</${def.tag}>`;

  const inner = [...blockParts];
  if (inlineParts.length > 0) inner.unshift(pad + '  ' + inlineParts.join(''));

  if (inner.length === 0) return `${pad}${open}></${def.tag}>`;
  return `${pad}${open}>\n${inner.join('\n')}\n${pad}</${def.tag}>`;
}

// NOTE (M6 #38, SPEC-0005 Req 10): the legacy single-file document export
// (`exportDocumentToHtml`) was retired — it ignored breakpoint overrides.
// `exportSite` (src/render/site.ts) is the only publishable export; legacy
// single-document JSON *loading* (`parseDocument`) stays.
