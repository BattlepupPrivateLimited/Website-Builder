import type { PropertyValue, SceneNode } from './types';

/**
 * SVG shape geometry (SPEC-0008 follow-up): regular polygons and stars as
 * point lists in a 100×100 box, plus the mask-image data URIs derived from
 * them. One computation shared by the shape elements' `points` attribute
 * (canvas + export) and by node masks (resolveStyle), so both surfaces
 * always agree.
 */

export type MaskShape = 'circle' | 'ellipse' | 'rect' | 'polygon' | 'star';

function fmt(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** Points string for a regular polygon (default: 100×100 box, top start). */
export function polygonPoints(
  sides: number,
  cx = 50,
  cy = 50,
  radius = 48,
  rotationDeg = -90,
): string {
  const count = Math.max(3, Math.round(sides));
  const points: string[] = [];
  for (let i = 0; i < count; i++) {
    const angle = ((rotationDeg + (i * 360) / count) * Math.PI) / 180;
    points.push(`${fmt(cx + radius * Math.cos(angle))},${fmt(cy + radius * Math.sin(angle))}`);
  }
  return points.join(' ');
}

/** Points string for a star: outer/inner alternating vertices. */
export function starPoints(
  points: number,
  cx = 50,
  cy = 50,
  outerRadius = 48,
  innerRatio = 0.5,
  rotationDeg = -90,
): string {
  const count = Math.max(3, Math.round(points));
  const coords: string[] = [];
  for (let i = 0; i < count * 2; i++) {
    const radius = i % 2 === 0 ? outerRadius : outerRadius * innerRatio;
    const angle = ((rotationDeg + (i * 180) / count) * Math.PI) / 180;
    coords.push(`${fmt(cx + radius * Math.cos(angle))},${fmt(cy + radius * Math.sin(angle))}`);
  }
  return coords.join(' ');
}

function numberProp(props: Record<string, PropertyValue>, name: string, fallback: number): number {
  const value = props[name];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

/**
 * Computed `points` attribute for polygon/star shape elements, or null for
 * other types. Consumed props: `polygon-sides`, `star-points`,
 * `star-inner` (ratio 0..1), `shape-cx`, `shape-cy`, `shape-r`.
 */
export function shapePointsAttribute(node: SceneNode): string | null {
  if (node.type === 'polygon' || node.type === 'svg-polygon') {
    return polygonPoints(
      numberProp(node.props, 'polygon-sides', 5),
      numberProp(node.props, 'shape-cx', 50),
      numberProp(node.props, 'shape-cy', 50),
      numberProp(node.props, 'shape-r', 48),
    );
  }
  if (node.type === 'star') {
    return starPoints(
      numberProp(node.props, 'star-points', 5),
      numberProp(node.props, 'shape-cx', 50),
      numberProp(node.props, 'shape-cy', 50),
      numberProp(node.props, 'shape-r', 48),
      Math.min(0.95, Math.max(0.05, numberProp(node.props, 'star-inner', 0.5))),
    );
  }
  return null;
}

/** SVG markup (in the 100×100 box) for a mask shape name. */
export function maskShapeSvg(shape: MaskShape, points = 5): string {
  switch (shape) {
    case 'circle':
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="white"/></svg>';
    case 'ellipse':
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><ellipse cx="50" cy="50" rx="50" ry="50" fill="white"/></svg>';
    case 'rect':
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="100" height="100" fill="white"/></svg>';
    case 'polygon':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="${polygonPoints(points)}" fill="white"/></svg>`;
    case 'star':
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="${starPoints(points)}" fill="white"/></svg>`;
  }
}

/** Self-contained mask-image data URI for a shape (100×100, stretched). */
export function shapeMaskDataUri(shape: MaskShape, points = 5): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(maskShapeSvg(shape, points))}`;
}

export function isMaskShape(value: string | undefined): value is MaskShape {
  return value === 'circle' || value === 'ellipse' || value === 'rect' || value === 'polygon' || value === 'star';
}
