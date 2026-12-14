import { INSPECTOR_USAGE, PropertyHint, PropertyUsage, type PropertyDef } from './types';

type PropertyOptions<T> = Omit<PropertyDef<T>, 'usage'> & { usage?: number };

/** Declare a property that is serialized and shown in the inspector. */
export function exportedProp<T>(options: PropertyOptions<T>): PropertyDef<T> {
  return { usage: INSPECTOR_USAGE, ...options };
}

/** Parse a Godot-style enum hint ("row:Row,column:Column"). */
export function enumOptions(hintString = ''): { value: string; label: string }[] {
  return hintString
    .split(',')
    .filter((entry) => entry.trim() !== '')
    .map((entry) => {
      const separator = entry.indexOf(':');
      if (separator === -1) {
        const value = entry.trim();
        return { value, label: value };
      }
      return {
        value: entry.slice(0, separator).trim(),
        label: entry.slice(separator + 1).trim(),
      };
    });
}

/** Parse a range hint ("0,1,0.01"). */
export function rangeOptions(hintString = ''): { min: number; max: number; step: number } {
  const [min = 0, max = 100, step = 1] = hintString.split(',').map(Number);
  return { min, max, step };
}

/**
 * The Advanced raw-CSS escape hatch (issue #17): a plain string prop named
 * `custom-css` on every built-in def. It has no `css`/`attr`/`content`
 * mapping — `resolveStyle` consumes it directly after PropertyDef resolution.
 */
export const CUSTOM_CSS_PROPERTY = 'custom-css';

/** True when the property should be visible in the inspector. */
export function isInspectorProperty(property: PropertyDef): boolean {
  const usage = property.usage ?? INSPECTOR_USAGE;
  return (usage & PropertyUsage.Editor) !== 0 && (usage & PropertyUsage.NoInspector) === 0;
}

/** Unit sets for CssLength fields (SPEC-0005 Req 21). */
export const LENGTH_UNITS = ['px', '%', 'rem', 'em', 'vw', 'vh', 'vmin', 'vmax', 'ch', 'fr'] as const;
export const TIME_UNITS = ['s', 'ms'] as const;
export const ANGLE_UNITS = ['deg'] as const;
export const LENGTH_KEYWORDS = ['auto', 'min-content', 'max-content'] as const;

export type CssUnitKind = 'length' | 'time' | 'angle' | 'flex';

/** Unit dropdown options for a CssLength property (hintString "units:<kind>"). */
export function cssLengthUnits(property: PropertyDef): { units: readonly string[]; keywords: readonly string[] } {
  const kind = property.hintString?.startsWith('units:') ? property.hintString.slice('units:'.length) : '';
  if (kind === 'time') return { units: TIME_UNITS, keywords: [] };
  if (kind === 'angle') return { units: ANGLE_UNITS, keywords: [] };
  if (kind === 'flex') return { units: ['fr'], keywords: LENGTH_KEYWORDS };
  return { units: LENGTH_UNITS, keywords: LENGTH_KEYWORDS };
}

export interface ParsedCssLength {
  /** Numeric part as text ('' for keywords/freeform), unit suffix. */
  amount: string;
  unit: string;
  /** True when the whole value is a keyword like auto/min-content. */
  keyword: boolean;
  /** False for multi-value/freeform strings ("12px 20px", "repeat(…)") — keep text editing. */
  simple: boolean;
}

/** Split a simple "<number><unit>" length; keywords and freeform handled explicitly. */
export function parseCssLength(value: string): ParsedCssLength {
  const trimmed = value.trim();
  if ((LENGTH_KEYWORDS as readonly string[]).includes(trimmed)) {
    return { amount: '', unit: trimmed, keyword: true, simple: true };
  }
  const match = trimmed.match(/^(-?[\d.]+)([a-z%]*)$/i);
  if (!match) return { amount: trimmed, unit: '', keyword: false, simple: false };
  return { amount: match[1], unit: match[2] || 'px', keyword: false, simple: true };
}

/** Recompose a simple length from amount + unit (keyword when unit is a keyword). */
export function formatCssLength(amount: string, unit: string): string {
  if ((LENGTH_KEYWORDS as readonly string[]).includes(unit)) return unit;
  const trimmed = amount.trim();
  if (trimmed === '') return '';
  // Tolerate typing a full "24px" into the numeric box: strip its suffix
  // so the selected unit is applied exactly once.
  const match = trimmed.match(/^(-?[\d.]+)([a-z%]*)$/i);
  const numeric = match ? match[1] : trimmed;
  return `${numeric}${unit || 'px'}`;
}

/** Placeholder text for artist-friendly CSS length fields. */
export function placeholderFor(property: PropertyDef): string | undefined {
  if (property.hint === PropertyHint.CssLength) return 'auto · 16px · 50% · 1rem';
  if (property.hint === PropertyHint.Url) return 'https://…';
  return undefined;
}
