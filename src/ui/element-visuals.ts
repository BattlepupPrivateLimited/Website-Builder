import type { NodeDef } from '../core/types';

/**
 * Tiny, dependency-free helpers shared by the hierarchy and the element
 * palette. They live outside ElementPalette so the hierarchy (which is always
 * mounted) does not pull the whole palette component into the initial bundle.
 */

const CATEGORY_GLYPHS: Record<string, string> = {
  Structure: '▦',
  Layout: '▭',
  Text: 'T',
  Media: '◉',
  Actions: '⬒',
  Forms: '✎',
  Tables: '▤',
  Components: '⬣',
};

export function categoryGlyph(category: string): string {
  return CATEGORY_GLYPHS[category] ?? '◇';
}

/** Deterministic per-element hue (owner, post-M6): every element type gets its own colour. */
export function elementHue(type: string): number {
  let hash = 0;
  for (let i = 0; i < type.length; i += 1) {
    hash = (hash * 31 + type.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

/** Colour for an element type at a given lightness (palette chips vs hierarchy glyphs). */
export function elementTint(type: string, lightness: number): string {
  return `hsl(${elementHue(type)} 45% ${lightness}%)`;
}

/** Palette chip background for an element type. */
export function elementColor(type: string): string {
  return elementTint(type, 38);
}

/**
 * Elements that cannot be dragged straight onto the page root: context-bound
 * defs with hard parent rules (li, option, figcaption, table parts) plus the
 * component slot placeholder. The palette groups these separately with a
 * warning so the constraint is visible before the drag (owner, post-M6).
 */
export function isContextBound(def: NodeDef): boolean {
  return (def.allowedParentTypes?.length ?? 0) > 0 || def.type === 'component-slot';
}
