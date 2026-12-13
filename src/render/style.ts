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
  const style: Record<string, string> = { ...def.baseStyle };

  for (const property of def.properties) {
    if (!property.css) continue;
    const raw = props[property.name];
    if (raw === undefined || raw === null || raw === '') continue;
    const value = formatValue(property, raw);
    if (value !== '') style[property.css] = value;
  }

  return style;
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
