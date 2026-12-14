/**
 * Canvas viewport-unit resolution.
 *
 * The editor renders each breakpoint inside a fixed-size frame `<div>`, so
 * real `vh`/`vw` would resolve against the app window instead of the frame
 * being designed. Export keeps the authored units; the canvas rewrites them
 * to the frame's pixel size so the preview matches the exported page.
 */

export interface ViewportSize {
  width: number;
  height: number;
}

const VIEWPORT_UNIT = /(-?\d*\.?\d+)((?:d|s|l)?v(?:h|w|min|max))/gi;

/** Replace every viewport unit in one CSS value with frame-relative pixels. */
export function resolveViewportUnits(value: string, size: ViewportSize): string {
  if (!/(?:d|s|l)?v(?:h|w|min|max)/i.test(value)) return value;
  return value.replace(VIEWPORT_UNIT, (match, amount: string, unit: string) => {
    const n = Number.parseFloat(amount);
    if (!Number.isFinite(n)) return match;
    const lower = unit.toLowerCase();
    const base = lower.endsWith('h')
      ? size.height
      : lower.endsWith('w')
        ? size.width
        : lower.endsWith('min')
          ? Math.min(size.width, size.height)
          : Math.max(size.width, size.height);
    return `${(n * base) / 100}px`;
  });
}

/** Rewrite viewport units across a declaration block (unchanged when none). */
export function resolveViewportStyles(
  style: Record<string, string>,
  size?: ViewportSize,
): Record<string, string> {
  if (!size) return style;
  let changed = false;
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(style)) {
    const next = resolveViewportUnits(value, size);
    if (next !== value) changed = true;
    out[name] = next;
  }
  return changed ? out : style;
}
