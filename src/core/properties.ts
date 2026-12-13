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

/** Placeholder text for artist-friendly CSS length fields. */
export function placeholderFor(property: PropertyDef): string | undefined {
  if (property.hint === PropertyHint.CssLength) return 'auto · 16px · 50% · 1rem';
  if (property.hint === PropertyHint.Url) return 'https://…';
  return undefined;
}
