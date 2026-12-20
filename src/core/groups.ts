import type { SceneNode } from './types';

/**
 * Editor groups + unique names (SPEC-0008 parity G5/G11): persistent tags on
 * nodes used for selection/search facets in the editor only — never
 * exported. Unique names (`%Name` in Godot) must be unique within the tree
 * the node was authored in (page root or component definition root).
 */

export interface GroupSummary {
  name: string;
  count: number;
  nodeIds: string[];
}

/** Parse a comma-separated groups field: trims, drops empties, dedupes in order. */
export function parseGroupsInput(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(',')) {
    const name = part.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

function walkTree(root: SceneNode, visit: (node: SceneNode) => void): void {
  visit(root);
  for (const child of root.children) walkTree(child, visit);
  if (root.component?.slots) {
    for (const slotChildren of Object.values(root.component.slots)) {
      slotChildren.forEach((child) => walkTree(child, visit));
    }
  }
}

/** Every group tag in the tree with member counts, sorted by name. */
export function collectGroups(root: SceneNode): GroupSummary[] {
  const byName = new Map<string, GroupSummary>();
  walkTree(root, (node) => {
    for (const name of node.editor?.groups ?? []) {
      const existing = byName.get(name);
      if (existing) {
        existing.count += 1;
        existing.nodeIds.push(node.id);
      } else {
        byName.set(name, { name, count: 1, nodeIds: [node.id] });
      }
    }
  });
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Names claimed by more than one unique-name node in the tree (sorted). */
export function uniqueNameCollisions(root: SceneNode): string[] {
  const counts = new Map<string, number>();
  walkTree(root, (node) => {
    if (!node.editor?.uniqueName) return;
    const name = node.name.trim();
    if (!name) return;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  });
  return [...counts.entries()].filter(([, count]) => count > 1).map(([name]) => name).sort();
}
