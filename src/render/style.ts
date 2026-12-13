import { formatPropertyValue, isTokenRef } from '../core/tokens';
import type { NodeDef, PropertyDef, SceneNode } from '../core/types';

function formatValue(property: PropertyDef, raw: unknown): string {
  if (isTokenRef(raw)) return formatPropertyValue(raw);
  if (property.format) return property.format(raw);
  if (typeof raw === 'boolean') return raw ? '1' : '0';
  return String(raw);
}

/** Resolve the CSS declarations for a node from its base style and props. */
export function resolveStyle(def: NodeDef, node: SceneNode): Record<string, string> {
  const style: Record<string, string> = { ...def.baseStyle };

  for (const property of def.properties) {
    if (!property.css) continue;
    const raw = node.props[property.name];
    if (raw === undefined || raw === null || raw === '') continue;
    const value = formatValue(property, raw);
    if (value !== '') style[property.css] = value;
  }

  return style;
}

/** Resolve HTML attributes (src, href, alt, ...) for a node. */
export function resolveAttributes(def: NodeDef, node: SceneNode): Record<string, string> {
  const attributes: Record<string, string> = {};

  for (const property of def.properties) {
    if (!property.attr) continue;
    const raw = node.props[property.name];
    if (raw === undefined || raw === null || raw === '') continue;
    attributes[property.attr] = isTokenRef(raw) ? formatPropertyValue(raw) : String(raw);
  }

  return attributes;
}

/** Resolve the text content for a node, if it has a content property. */
export function resolveContent(def: NodeDef, node: SceneNode): string | null {
  for (const property of def.properties) {
    if (!property.content) continue;
    const raw = node.props[property.name];
    if (raw === undefined || raw === null) return '';
    return isTokenRef(raw) ? formatPropertyValue(raw) : String(raw);
  }
  return null;
}
