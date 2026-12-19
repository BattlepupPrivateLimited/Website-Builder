import { resolveNodeDef } from '../core/registry';
import type { SceneNode } from '../core/types';

const INLINE_TAGS = new Set([
  'span',
  'a',
  'code',
  'label',
  'em',
  'strong',
  'img',
  'video',
  'audio',
  'input',
  'select',
  'textarea',
  'button',
  'iframe',
  'br',
]);

/**
 * The display value show/toggle should restore for a node (Req 18).
 * Lives outside the site exporter so the editor canvas (Viewport) does not
 * pull the whole export pipeline into the initial bundle (SPEC-0008 A1).
 */
export function naturalDisplay(node: SceneNode): string {
  const def = resolveNodeDef(node.type);
  const authored = node.props.display;
  if (typeof authored === 'string' && authored !== '' && authored !== 'none') return authored;
  const base = def.baseStyle?.display;
  if (base && base !== 'none') return base;
  return INLINE_TAGS.has(def.tag) ? 'inline' : 'block';
}
