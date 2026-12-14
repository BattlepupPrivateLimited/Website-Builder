/**
 * Resize-handle targeting for flex items.
 *
 * A flex item's `width`/`height` is often ignored (grow/shrink/basis win), so
 * dragging the handle along the parent's main axis edits the flex amount
 * (`flex-basis`) instead. The cross axis keeps the plain size property.
 */

export type ResizeAxis = 'width' | 'height';

/** Main axis of a flex parent, or null for block/grid layouts. */
export function flexMainAxis(parentDisplay: string, flexDirection: string): ResizeAxis | null {
  if (!parentDisplay.includes('flex')) return null;
  return flexDirection.startsWith('column') ? 'height' : 'width';
}

/** Property one resize-handle axis should write for the given parent layout. */
export function resizeTarget(
  axis: ResizeAxis,
  parentDisplay: string,
  flexDirection: string,
): ResizeAxis | 'basis' {
  return flexMainAxis(parentDisplay, flexDirection) === axis ? 'basis' : axis;
}
