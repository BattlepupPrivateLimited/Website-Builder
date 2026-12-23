import { canonicalPropertyName, cssOverrideDeclarations } from '../core/css-overrides';
import { CUSTOM_CSS_PROPERTY } from '../core/properties';
import { sanitizeSnippetCss } from '../core/snippets';
import { resolveNodeDef } from '../core/registry';
import { isMaskShape, shapeMaskDataUri, shapePointsAttribute } from '../core/shapes';
import { formatPropertyValue, isTokenRef } from '../core/tokens';
import {
  isPseudoType,
  type InteractiveState,
  type NodeDef,
  type PropertyDef,
  type PropertyValue,
  type SceneNode,
} from '../core/types';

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

  // Custom-code snippet CSS (SPEC-0006 R22, ADR-0007): a sanitized
  // declaration list merged into the wrapper style, shared by canvas/export.
  const snippetCss = props['snippet-css'];
  if (typeof snippetCss === 'string' && snippetCss.trim() !== '') {
    for (const declaration of sanitizeSnippetCss(snippetCss).css.split('; ')) {
      const colon = declaration.indexOf(':');
      if (colon === -1) continue;
      const name = declaration.slice(0, colon).trim();
      const value = declaration.slice(colon + 1).trim();
      if (name && value) style[canonicalPropertyName(name)] = value;
    }
  }

  // Positioning anchors (Req 23): a set anchor overrides the inset edges
  // and implies absolute positioning unless position is already non-static.
  const anchorStyle = resolveAnchorStyle(props);
  Object.assign(style, anchorStyle.declarations);

  // Transform components (Req 28) compose into one `transform`, with the
  // anchor centering translation first so both survive.
  const transformParts: string[] = [];
  if (anchorStyle.translate) transformParts.push(anchorStyle.translate);
  const userTransform = resolveTransform(props);
  if (userTransform) transformParts.push(userTransform);
  if (transformParts.length > 0) style.transform = transformParts.join(' ');

  // Radial containers (SPEC-0008 A2): `display: radial` is an editor-side
  // layout mode, not a CSS display value — the box itself is block-level
  // and must be a positioned ancestor for its ring children (core/radial.ts
  // places the children; canvas and export share this translation).
  if (def.type === 'radial' || style.display === 'radial') {
    style.display = 'block';
    if (!style.position || style.position === 'static') style.position = 'relative';
  }

  // Shape masks: `mask-shape` is an editor-friendly enum consumed here
  // (canvas + export share this path); empty/unset leaves the box square.
  const maskShape = stringProp(props, 'mask-shape');
  if (isMaskShape(maskShape)) {
    const pointsRaw = props['mask-points'];
    const points =
      typeof pointsRaw === 'number' && Number.isFinite(pointsRaw)
        ? pointsRaw
        : Number.parseInt(stringProp(props, 'mask-points') || '5', 10);
    const uri = `url("${shapeMaskDataUri(maskShape, Number.isFinite(points) ? points : 5)}")`;
    style['mask-image'] = uri;
    style['-webkit-mask-image'] = uri;
    style['mask-size'] = '100% 100%';
    style['-webkit-mask-size'] = '100% 100%';
    style['mask-repeat'] = 'no-repeat';
    style['-webkit-mask-repeat'] = 'no-repeat';
  }

  // Advanced raw CSS (#17): applied last, so explicit declarations win over
  // PropertyDef resolution on conflict. Read straight from props so it also
  // works for defs registered without the property (older docs, components).
  const customCss = props[CUSTOM_CSS_PROPERTY];
  if (typeof customCss === 'string' && customCss.trim() !== '') {
    Object.assign(style, parseCustomCss(customCss));
  }

  // Typed CSS overrides win last: they are the explicit, typed escape hatch
  // that shadows (blocks) the abstraction that writes the same declaration.
  Object.assign(style, cssOverrideDeclarations(props));

  return style;
}

function stringProp(props: Props, name: string): string {
  const value = props[name];
  if (value === undefined || value === null || typeof value === 'boolean') return '';
  if (isTokenRef(value)) return formatPropertyValue(value);
  return String(value);
}

/**
 * 9-point anchor (Req 23) -> inset declarations + optional centering
 * translate. Corner anchors pin two edges at the offsets; edge anchors
 * pin one edge at the offset and center the other axis with a
 * `calc(-50% + offset)` translation; stretch pins all four edges.
 * Explicit top/right/bottom/left props still apply to edges the anchor
 * does not mention.
 */
export function resolveAnchorStyle(props: Props): { declarations: Record<string, string>; translate?: string } {
  const anchor = stringProp(props, 'anchor');
  if (!anchor || anchor === 'none') return { declarations: {} };
  const ox = stringProp(props, 'offset-x') || '0px';
  const oy = stringProp(props, 'offset-y') || '0px';
  // Per-edge offsets (R15) override the shared X/Y offset on pinned edges.
  const edgeOffset = (edge: 'top' | 'right' | 'bottom' | 'left'): string =>
    stringProp(props, `offset-${edge}`) || (edge === 'left' || edge === 'right' ? ox : oy);
  const declarations: Record<string, string> = {};
  const position = stringProp(props, 'position');
  if (!position || position === 'static') declarations.position = 'absolute';
  const centerX = `calc(-50% + ${ox})`;
  const centerY = `calc(-50% + ${oy})`;
  let translate: string | undefined;
  switch (anchor) {
    case 'stretch':
      declarations.top = edgeOffset('top');
      declarations.right = edgeOffset('right');
      declarations.bottom = edgeOffset('bottom');
      declarations.left = edgeOffset('left');
      break;
    case 'top-left':
      declarations.top = edgeOffset('top');
      declarations.left = edgeOffset('left');
      break;
    case 'top-center':
      declarations.top = edgeOffset('top');
      declarations.left = '50%';
      translate = `translateX(${centerX})`;
      break;
    case 'top-right':
      declarations.top = edgeOffset('top');
      declarations.right = edgeOffset('right');
      break;
    case 'center-left':
      declarations.left = edgeOffset('left');
      declarations.top = '50%';
      translate = `translateY(${centerY})`;
      break;
    case 'center':
      declarations.left = '50%';
      declarations.top = '50%';
      translate = `translate(${centerX}, ${centerY})`;
      break;
    case 'center-right':
      declarations.right = edgeOffset('right');
      declarations.top = '50%';
      translate = `translateY(${centerY})`;
      break;
    case 'bottom-left':
      declarations.bottom = edgeOffset('bottom');
      declarations.left = edgeOffset('left');
      break;
    case 'bottom-center':
      declarations.bottom = edgeOffset('bottom');
      declarations.left = '50%';
      translate = `translateX(${centerX})`;
      break;
    case 'bottom-right':
      declarations.bottom = edgeOffset('bottom');
      declarations.right = edgeOffset('right');
      break;
    default:
      return { declarations: {} };
  }
  return { declarations, translate };
}

/** Compose translate/rotate/scale/skew component props (Req 28). Empty when unset. */
export function resolveTransform(props: Props): string {
  const parts: string[] = [];
  const tx = stringProp(props, 'translate-x');
  const ty = stringProp(props, 'translate-y');
  if (tx || ty) parts.push(`translate(${tx || '0px'}, ${ty || '0px'})`);
  const rotate = stringProp(props, 'rotate');
  if (rotate) parts.push(`rotate(${rotate})`);
  const scale = props.scale;
  if (typeof scale === 'number' && scale !== 1) parts.push(`scale(${scale})`);
  else if (typeof scale === 'string' && scale !== '' && scale !== '1') parts.push(`scale(${scale})`);
  const skewX = stringProp(props, 'skew-x');
  const skewY = stringProp(props, 'skew-y');
  if (skewX || skewY) parts.push(`skew(${skewX || '0deg'}, ${skewY || '0deg'})`);
  return parts.join(' ');
}

/**
 * Declarations for one interactive-state layer (Req 30): the node's
 * `stateProps[state]` values resolved through the def's PropertyDefs.
 */
export function stateStyleDeclarations(
  def: NodeDef,
  node: SceneNode,
  state: InteractiveState,
  props: Props = node.props,
): Record<string, string> {
  void props;
  const layer = node.stateProps?.[state];
  if (!layer) return {};
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(layer)) {
    const property = def.properties.find((p) => p.name === name);
    if (!property?.css || value === '' || value === undefined) continue;
    const formatted = formatValue(property, value);
    if (formatted !== '') out[canonicalPropertyName(property.css)] = formatted;
  }
  return out;
}

/**
 * Declarations for a ::before/::after pseudo node (Req 29): its props
 * through its def, plus `content` as a quoted CSS string. The pseudo
 * node's own `display` etc. resolve like any node's style.
 */
export function pseudoStyleDeclarations(
  pseudoNode: SceneNode,
  props: Props = pseudoNode.props,
): Record<string, string> {
  if (!isPseudoType(pseudoNode.type)) return {};
  const declarations = resolveStyle(resolveNodeDef(pseudoNode.type), pseudoNode, props);
  const content = props.content;
  const text =
    content === undefined || content === null
      ? ''
      : isTokenRef(content)
        ? formatPropertyValue(content)
        : String(content);
  declarations.content = JSON.stringify(text);
  return declarations;
}

const CUSTOM_PROPERTY_NAME = /^-{0,2}[a-zA-Z_][a-zA-Z0-9_-]*$/;

// Canonicalization lives in core (shared with typed CSS overrides); kept
// re-exported here because existing callers import it from the renderer.
export { canonicalPropertyName };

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

  // Polygon/star geometry is computed from shape props (sides/points/centre)
  // rather than stored as a raw points string — one computation shared by
  // canvas and export.
  const points = shapePointsAttribute({ ...node, props });
  if (points !== null) attributes.points = points;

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
