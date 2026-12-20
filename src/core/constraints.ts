import { resolveNodeDef } from './registry';
import { isPseudoType, type SceneNode } from './types';

/**
 * Hybrid nesting constraints (SPEC-0005 Req 8/9, M6 #38): nesting is
 * structurally free except where browsers repair or break rendering —
 * `li` outside `ul/ol/menu`, table parts outside their table contexts,
 * `option` outside `select/datalist`, `figcaption` outside `figure`.
 * The rules live on element definitions (`allowedParentTypes`) and are
 * enforced here, in core tree ops, so the UI (palette, drag, paste,
 * hierarchy add-child) and tests share one implementation.
 *
 * Existing projects that already violate a rule are grandfathered:
 * `findConstraintViolations` only *reports* them (warning badges);
 * loaders never rewrite them, and only new violations are blocked.
 */

const VOID_TAGS = new Set(['img', 'input', 'br', 'hr', 'link', 'meta', 'source', 'col', 'wbr']);

/**
 * Phrasing containers (HTML content model): `<p>` and headings may only
 * contain phrasing content — browsers auto-close them before block
 * children, which breaks both the canvas (hydration errors) and exports.
 */
const PHRASING_CONTAINER_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const PHRASING_TAGS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'em', 'i', 'img',
  'input', 'kbd', 'label', 'mark', 'q', 'ruby', 's', 'samp', 'select', 'small',
  'span', 'strong', 'sub', 'sup', 'textarea', 'time', 'u', 'var', 'wbr', 'audio', 'video',
]);

/** Tags whose elements cannot render children in HTML at all. */
export function isVoidTag(tag: string): boolean {
  return VOID_TAGS.has(tag);
}

/** All child lists of a node, including component-slot children. */
function childLists(node: SceneNode): SceneNode[][] {
  const lists = [node.children];
  if (node.component?.slots) lists.push(...Object.values(node.component.slots));
  return lists;
}

export interface ConstraintViolation {
  nodeId: string;
  /** Direct parent node id, or '' when the node is the root. */
  parentId: string;
  message: string;
}

/**
 * Validate placing a direct child of type `childType` under `parent`.
 * Returns a human-readable block message, or null when allowed.
 * Pseudo nodes (`pseudo-before`/`pseudo-after`) may sit under any
 * non-void parent; real children under a pseudo node are blocked by its
 * `allowChildren: false` definition.
 */
export function parentViolation(parent: SceneNode, childType: string): string | null {
  const parentDef = resolveNodeDef(parent.type);
  if (isVoidTag(parentDef.tag)) {
    return `${parentDef.label} (${parentDef.tag}) cannot contain children.`;
  }
  if (parentDef.allowChildren === false && !isPseudoType(childType)) {
    return `${parentDef.label} cannot contain children.`;
  }
  if (isPseudoType(childType)) return null;
  const childDef = resolveNodeDef(childType);
  const allowed = childDef.allowedParentTypes;
  if (allowed && !allowed.includes(parent.type)) {
    return `${childDef.label} must be placed inside ${allowed
      .map((t) => resolveNodeDef(t).label)
      .join(' or ')} — ${parentDef.label} is not a valid parent.`;
  }
  if (PHRASING_CONTAINER_TAGS.has(parentDef.tag) && !PHRASING_TAGS.has(childDef.tag)) {
    return `${parentDef.label} (${parentDef.tag}) can only contain text and phrasing elements — ${childDef.label} (${childDef.tag}) is not one.`;
  }
  return null;
}

/** True when a node of `childType` may be inserted under `parent`. */
export function canBeChildOf(parent: SceneNode, childType: string): boolean {
  return parentViolation(parent, childType) === null;
}

/**
 * Validate a whole subtree about to be inserted under `parent`: the
 * subtree root against the parent, plus every internal edge (so a new
 * subtree cannot smuggle in a fresh violation). Returns the first
 * block message, or null when the subtree is insertable.
 */
export function subtreeViolation(parent: SceneNode, subtree: SceneNode): string | null {
  const own = parentViolation(parent, subtree.type);
  if (own) return own;
  return subtreeInternalViolation(subtree);
}

/** First violation among a subtree's internal edges, ignoring its root edge. */
export function subtreeInternalViolation(subtree: SceneNode): string | null {
  let message: string | null = null;
  const walk = (node: SceneNode): void => {
    if (message) return;
    for (const list of childLists(node)) {
      for (const child of list) {
        const bad = parentViolation(node, child.type);
        if (bad) {
          message = bad;
          return;
        }
        walk(child);
        if (message) return;
      }
    }
  };
  walk(subtree);
  return message;
}

/** Every current nesting violation in a tree (grandfather warnings, Req 9). */
export function findConstraintViolations(root: SceneNode): ConstraintViolation[] {
  const violations: ConstraintViolation[] = [];
  const walk = (node: SceneNode): void => {
    for (const list of childLists(node)) {
      for (const child of list) {
        const bad = parentViolation(node, child.type);
        if (bad) violations.push({ nodeId: child.id, parentId: node.id, message: bad });
        walk(child);
      }
    }
  };
  walk(root);
  return violations;
}

/** Warning message for one node id, or undefined when it nests legally. */
export function constraintWarningFor(root: SceneNode, nodeId: string): string | undefined {
  return findConstraintViolations(root).find((v) => v.nodeId === nodeId)?.message;
}
