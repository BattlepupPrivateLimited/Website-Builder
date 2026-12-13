import { CUSTOM_CSS_PROPERTY } from '../core/properties';
import { formatPropertyValue, isTokenRef } from '../core/tokens';
import type { NodeDef, PropertyDef, PropertyValue, SceneNode } from '../core/types';

type Props = Record<string, PropertyValue>;

function formatValue(property: PropertyDef, raw: unknown): string {
  if (isTokenRef(raw)) return formatPropertyValue(raw);
  if (property.format) return property.format(raw);
  if (typeof raw === 'boolean') return raw ? '1' : '0';
  return String(raw);
}

/**
 * Resolve the CSS declarations for a node from its base style and props.
 * Pass breakpoint-effective props (see `effectivePropsByNodeId`) to render
 * the node as it appears at a given breakpoint.
 */
export function resolveStyle(
  def: NodeDef,
  node: SceneNode,
  props: Props = node.props,
): Record<string, string> {
  // Canonical kebab-case keys throughout, so baseStyle (camelCase), PropertyDef
  // css names and raw custom CSS all merge onto the same declaration slot.
  const style: Record<string, string> = {};
  for (const [name, value] of Object.entries(def.baseStyle ?? {})) {
    style[canonicalPropertyName(name)] = value;
  }

  for (const property of def.properties) {
    if (!property.css) continue;
    const raw = props[property.name];
    if (raw === undefined || raw === null || raw === '') continue;
    const value = formatValue(property, raw);
    if (value !== '') style[canonicalPropertyName(property.css)] = value;
  }

  // Advanced raw CSS (#17): applied last, so explicit declarations win over
  // PropertyDef resolution on conflict. Read straight from props so it also
  // works for defs registered without the property (older docs, components).
  const customCss = props[CUSTOM_CSS_PROPERTY];
  if (typeof customCss === 'string' && customCss.trim() !== '') {
    Object.assign(style, parseCustomCss(customCss));
  }

  return style;
}

const CUSTOM_PROPERTY_NAME = /^-{0,2}[a-zA-Z_][a-zA-Z0-9_-]*$/;

/**
 * Canonical CSS property name: lowercase kebab-case for standard/vendor
 * properties (camelCase and ALL-CAPS spellings accepted), exact spelling
 * preserved after `--` because custom property names are case-sensitive.
 */
export function canonicalPropertyName(name: string): string {
  if (name.startsWith('--')) return name;
  if (/^[A-Z-]+$/.test(name)) return name.toLowerCase();
  const kebab = name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
  return /^ms[A-Z]/.test(name) ? `-${kebab}` : kebab;
}

/** Remove CSS comments outside quoted strings. */
function stripComments(text: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < text.length) out += text[++i];
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? text.length : end + 1;
      out += ' ';
      continue;
    }
    out += ch;
  }
  return out;
}

/** Split on top-level semicolons only (not inside quotes or parentheses, e.g. data URIs). */
function splitDeclarations(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ';' && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/**
 * Parse raw `name: value;` declarations from the custom-css escape hatch.
 * Malformed segments (no colon, invalid name, empty value, braces) are skipped
 * rather than failing resolution; a trailing `!important` (spaced or not) is
 * stripped because raw CSS already wins by being applied last.
 */
export function parseCustomCss(text: string): Record<string, string> {
  const declarations: Record<string, string> = {};
  for (const segment of splitDeclarations(stripComments(text))) {
    const colon = segment.indexOf(':');
    if (colon === -1) continue;
    const name = segment.slice(0, colon).trim();
    const value = segment
      .slice(colon + 1)
      .trim()
      .replace(/\s*!\s*important\s*$/i, '');
    if (!CUSTOM_PROPERTY_NAME.test(name)) continue;
    if (value === '' || value.includes('{') || value.includes('}')) continue;
    declarations[canonicalPropertyName(name)] = value;
  }
  return declarations;
}

/** Names of a def's boolean-typed attributes (type keyed off the contract, not a name list). */
export function booleanAttributeNames(def: NodeDef): Set<string> {
  return new Set(
    def.properties.filter((p) => p.attr && p.type === 'boolean').map((p) => p.attr as string),
  );
}

/** Resolve HTML attributes (src, href, alt, ...) for a node. */
export function resolveAttributes(
  def: NodeDef,
  node: SceneNode,
  props: Props = node.props,
): Record<string, string> {
  const attributes: Record<string, string> = {};

  for (const property of def.properties) {
    if (!property.attr) continue;
    const raw = props[property.name];
    if (raw === undefined || raw === null || raw === '') continue;
    // Boolean attributes are presence-based: false omits the attribute,
    // true emits it bare (``), never the string "false"/"true".
    if (typeof raw === 'boolean') {
      if (raw) attributes[property.attr] = '';
      continue;
    }
    attributes[property.attr] = isTokenRef(raw) ? formatPropertyValue(raw) : String(raw);
  }

  return attributes;
}

/** Resolve the text content for a node, if it has a content property. */
export function resolveContent(
  def: NodeDef,
  node: SceneNode,
  props: Props = node.props,
): string | null {
  for (const property of def.properties) {
    if (!property.content) continue;
    const raw = props[property.name];
    if (raw === undefined || raw === null) return '';
    return isTokenRef(raw) ? formatPropertyValue(raw) : String(raw);
  }
  return null;
}
