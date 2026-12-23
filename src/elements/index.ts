import { CUSTOM_CSS_PROPERTY } from '../core/properties';
import { registerNode } from '../core/registry';
import { INSPECTOR_USAGE, PropertyUsage, type NodeDef, type PropertyDef } from '../core/types';
import { basicNodeDefs } from './basic';
import { advancedCssProp, LOW_LEVEL_PROPERTY_NAMES, universalProps } from './shared';

let registered = false;

const INLINE_TAGS = new Set(['span', 'a', 'code', 'label', 'em', 'strong', 'small', 'abbr']);
const INLINE_BLOCK_TAGS = new Set(['button', 'img', 'video', 'audio', 'input', 'select', 'textarea', 'iframe']);

/** Tag-appropriate default display for defs that don't declare one (Req 20). */
function defaultDisplayFor(def: NodeDef): string {
  const base = def.baseStyle?.display;
  if (base) return base;
  if (INLINE_TAGS.has(def.tag)) return 'inline';
  if (INLINE_BLOCK_TAGS.has(def.tag)) return 'inline-block';
  if (def.tag === 'table') return 'table';
  return 'block';
}

/** Fold low-level CSS controls into the Advanced group (SPEC-0011). */
function simplify(property: PropertyDef): PropertyDef {
  if (!LOW_LEVEL_PROPERTY_NAMES.has(property.name)) return property;
  const usage = property.usage ?? INSPECTOR_USAGE;
  if ((usage & PropertyUsage.Advanced) !== 0) return property;
  return { ...property, usage: usage | PropertyUsage.Advanced };
}

/**
 * Register the built-in element library exactly once. Every def gains the
 * universal layout/positioning/transform surface (SPEC-0005 Req 20-28)
 * for property names it does not already declare, plus the Advanced
 * raw-CSS escape hatch (#17).
 */
export function registerBuiltinNodes(): void {
  if (registered) return;
  for (const def of basicNodeDefs) {
    const names = new Set(def.properties.map((p) => p.name));
    const extras = universalProps
      .filter((p) => !names.has(p.name))
      .map((p) =>
        p.name === 'display' ? { ...p, default: defaultDisplayFor(def) } : p,
      );
    const withUniversal = [...def.properties, ...extras].map(simplify);
    const properties = withUniversal.some((p) => p.name === CUSTOM_CSS_PROPERTY)
      ? withUniversal
      : [...withUniversal, advancedCssProp];
    registerNode({ ...def, properties });
  }
  registered = true;
}
