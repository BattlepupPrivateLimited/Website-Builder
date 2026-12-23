import type { NodeDef, PropertyDef, PropertyValue } from './types';

/**
 * Typed CSS overrides (the Godot-style "control layer" pivot).
 *
 * The inspector leads with artist-facing abstractions (Layout, Size, Spacing,
 * Appearance, ...). Any CSS declaration can still be pinned by hand as a typed
 * override stored in the node's ordinary props under the reserved `css:`
 * prefix, e.g. `css:padding: '4px 12px'`. Because they are plain props they
 * flow through breakpoint overrides, history and serialization unchanged.
 *
 * An override *blocks* every abstraction that writes the same declaration:
 * the inspector disables those controls (and offers to clear the override),
 * and `resolveStyle` applies overrides last so canvas and export agree.
 */

export const CSS_OVERRIDE_PREFIX = 'css:';

export interface CssOverride {
  /** Declaration name, canonical kebab-case, e.g. "padding". */
  property: string;
  /** Authored value, e.g. "4px 12px". */
  value: string;
  /** Prop key in `node.props`, e.g. "css:padding". */
  key: string;
}

/** Canonical CSS property name: kebab-case, custom props keep their case. */
export function canonicalPropertyName(name: string): string {
  if (name.startsWith('--')) return name;
  if (/^[A-Z-]+$/.test(name)) return name.toLowerCase();
  const kebab = name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
  return /^ms[A-Z]/.test(name) ? `-${kebab}` : kebab;
}

const CSS_PROPERTY_NAME = /^-{0,2}[a-zA-Z_][a-zA-Z0-9_-]*$/;

/** True for a declaration name CSS would accept (custom props included). */
export function isValidCssPropertyName(name: string): boolean {
  return CSS_PROPERTY_NAME.test(name.trim());
}

/** A value is usable when non-empty and free of declaration/rule separators. */
export function isValidCssOverrideValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed !== '' && !/[;{}]/.test(trimmed);
}

export function isCssOverrideKey(key: string): boolean {
  return key.startsWith(CSS_OVERRIDE_PREFIX);
}

/** Prop key for one declaration: "padding" -> "css:padding". */
export function cssOverrideKey(property: string): string {
  return `${CSS_OVERRIDE_PREFIX}${canonicalPropertyName(property)}`;
}

/** Declaration name for an override key: "css:padding" -> "padding". */
export function cssOverrideName(key: string): string {
  return canonicalPropertyName(key.slice(CSS_OVERRIDE_PREFIX.length));
}

/**
 * Existing overrides from a props record, in insertion order, skipping
 * malformed names/values (they are retained in the document but inert).
 */
export function parseCssOverrides(props: Record<string, PropertyValue>): CssOverride[] {
  const overrides: CssOverride[] = [];
  for (const [key, raw] of Object.entries(props)) {
    if (!isCssOverrideKey(key) || typeof raw !== 'string') continue;
    const property = cssOverrideName(key);
    if (!isValidCssPropertyName(property) || !isValidCssOverrideValue(raw)) continue;
    overrides.push({ property, value: raw.trim(), key });
  }
  return overrides;
}

/** Effective declarations from typed overrides (later props entries win). */
export function cssOverrideDeclarations(
  props: Record<string, PropertyValue>,
): Record<string, string> {
  const declarations: Record<string, string> = {};
  for (const override of parseCssOverrides(props)) {
    declarations[override.property] = override.value;
  }
  return declarations;
}

/** Declarations an abstraction property writes (directly or via resolveStyle). */
const CONSUMED_DECLARATIONS: Record<string, readonly string[]> = {
  anchor: ['position', 'top', 'right', 'bottom', 'left', 'transform'],
  'offset-x': ['top', 'right', 'bottom', 'left', 'transform'],
  'offset-y': ['top', 'right', 'bottom', 'left', 'transform'],
  'offset-left': ['left'],
  'offset-right': ['right'],
  'offset-top': ['top'],
  'offset-bottom': ['bottom'],
  'translate-x': ['transform'],
  'translate-y': ['transform'],
  rotate: ['transform'],
  scale: ['transform'],
  'skew-x': ['transform'],
  'skew-y': ['transform'],
  'mask-shape': [
    'mask-image',
    '-webkit-mask-image',
    'mask-size',
    '-webkit-mask-size',
    'mask-repeat',
    '-webkit-mask-repeat',
  ],
  'mask-points': ['mask-image', '-webkit-mask-image'],
};

export function declarationsForProperty(property: PropertyDef): string[] {
  const consumed = CONSUMED_DECLARATIONS[property.name];
  if (consumed) return [...consumed];
  return property.css ? [canonicalPropertyName(property.css)] : [];
}

/**
 * Abstractions blocked by an override: property name -> the override that
 * shadows it. An override blocks a control when it pins any declaration the
 * control writes, so `css:padding` disables Padding and `css:left` disables
 * the anchor's left edge.
 */
export function blockedProperties(
  def: NodeDef,
  props: Record<string, PropertyValue>,
): Map<string, CssOverride> {
  const overrides = new Map(parseCssOverrides(props).map((o) => [o.property, o]));
  const blocked = new Map<string, CssOverride>();
  if (overrides.size === 0) return blocked;
  for (const property of def.properties) {
    if (isCssOverrideKey(property.name)) continue;
    for (const declaration of declarationsForProperty(property)) {
      const override = overrides.get(declaration);
      if (override) {
        blocked.set(property.name, override);
        break;
      }
    }
  }
  return blocked;
}

/** Every declaration a def's abstractions can write (the override catalog). */
export function overridableDeclarations(def: NodeDef): string[] {
  const names = new Set<string>();
  for (const property of def.properties) {
    for (const declaration of declarationsForProperty(property)) names.add(declaration);
  }
  for (const name of Object.keys(def.baseStyle ?? {})) names.add(canonicalPropertyName(name));
  return [...names].sort();
}

// --- Typed value editing ---------------------------------------------------

export type CssValueKind = 'color' | 'length' | 'number' | 'keyword' | 'text';

const COLOR_PROPERTIES = new Set([
  'color',
  'background',
  'background-color',
  'border-color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'outline-color',
  'text-decoration-color',
  'fill',
  'stroke',
  'caret-color',
  'accent-color',
]);

const NUMBER_PROPERTIES = new Set([
  'opacity',
  'z-index',
  'order',
  'flex-grow',
  'flex-shrink',
  'font-weight',
  'line-height',
  'scale',
]);

const LENGTH_PROPERTIES = new Set([
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'gap',
  'row-gap',
  'column-gap',
  'top',
  'right',
  'bottom',
  'left',
  'font-size',
  'letter-spacing',
  'border-width',
  'border-radius',
  'flex-basis',
]);

const KEYWORDS: Record<string, readonly string[]> = {
  display: ['block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'none', 'contents'],
  position: ['static', 'relative', 'absolute', 'fixed', 'sticky'],
  overflow: ['visible', 'hidden', 'auto', 'scroll', 'clip'],
  'overflow-x': ['visible', 'hidden', 'auto', 'scroll', 'clip'],
  'overflow-y': ['visible', 'hidden', 'auto', 'scroll', 'clip'],
  'text-align': ['left', 'center', 'right', 'justify', 'start', 'end'],
  'flex-direction': ['row', 'row-reverse', 'column', 'column-reverse'],
  'flex-wrap': ['nowrap', 'wrap', 'wrap-reverse'],
  'justify-content': ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'],
  'align-items': ['stretch', 'flex-start', 'center', 'flex-end', 'baseline'],
  'align-self': ['auto', 'stretch', 'flex-start', 'center', 'flex-end', 'baseline'],
  'align-content': ['normal', 'flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'stretch'],
  'border-style': ['solid', 'dashed', 'dotted', 'double', 'none'],
  'object-fit': ['cover', 'contain', 'fill', 'none', 'scale-down'],
  'pointer-events': ['auto', 'none'],
  'white-space': ['normal', 'nowrap', 'pre', 'pre-wrap', 'pre-line'],
  'text-transform': ['none', 'uppercase', 'lowercase', 'capitalize'],
  'font-style': ['normal', 'italic', 'oblique'],
  'text-decoration': ['none', 'underline', 'line-through', 'overline'],
  visibility: ['visible', 'hidden', 'collapse'],
  'mix-blend-mode': ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten'],
};

/** Editor widget family for a declaration's value. */
export function cssValueKind(property: string): CssValueKind {
  const name = canonicalPropertyName(property);
  if (KEYWORDS[name]) return 'keyword';
  if (COLOR_PROPERTIES.has(name)) return 'color';
  if (NUMBER_PROPERTIES.has(name)) return 'number';
  if (LENGTH_PROPERTIES.has(name)) return 'length';
  if (name.startsWith('--')) return 'text';
  return 'text';
}

/** Suggested values for a declaration (datalist / select options). */
export function cssValueOptions(property: string): readonly string[] {
  return KEYWORDS[canonicalPropertyName(property)] ?? [];
}

/**
 * Declarations offered by the "Add override" picker beyond the node's own
 * abstractions: the common hand-written ones artists reach for.
 */
export const COMMON_OVERRIDE_PROPERTIES: readonly string[] = [
  'background',
  'background-image',
  'box-shadow',
  'border',
  'outline',
  'transform',
  'filter',
  'cursor',
  'text-shadow',
  'white-space',
  'visibility',
  'aspect-ratio',
  'object-fit',
  'mix-blend-mode',
];
