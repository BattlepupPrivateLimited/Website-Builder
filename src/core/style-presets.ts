import type { PageFile, ProjectFile, PropertyValue, SceneNode, StylePreset } from './types';

/**
 * Style preset usage counting (SPEC-0006 R18): a node "uses" a preset when
 * its type matches and every bundle value is present with an equal value
 * (base props and state layers). Deep-equality via stable JSON encoding —
 * values are scalars or TokenRefs, so stringification is exact here.
 */

function valuesEqual(a: PropertyValue | undefined, b: PropertyValue | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function nodeUsesPreset(node: SceneNode, preset: StylePreset): boolean {
  if (node.type !== preset.elementType) return false;
  for (const [property, value] of Object.entries(preset.props)) {
    if (!valuesEqual(node.props[property], value)) return false;
  }
  if (preset.stateProps) {
    for (const [state, values] of Object.entries(preset.stateProps)) {
      const own = node.stateProps?.[state as keyof typeof node.stateProps];
      for (const [property, value] of Object.entries(values)) {
        if (!valuesEqual(own?.[property], value)) return false;
      }
    }
  }
  return true;
}

function walk(root: SceneNode, visit: (node: SceneNode) => void): void {
  visit(root);
  for (const child of root.children) walk(child, visit);
  if (root.component?.slots) {
    for (const slotChildren of Object.values(root.component.slots)) slotChildren.forEach((c) => walk(c, visit));
  }
}

/** Count authored nodes (pages + component definitions) matching a preset. */
export function countStylePresetUses(
  project: ProjectFile,
  pages: Record<string, PageFile>,
  preset: StylePreset,
): number {
  let count = 0;
  const visit = (node: SceneNode) => {
    if (nodeUsesPreset(node, preset)) count += 1;
  };
  for (const page of Object.values(pages)) walk(page.root, visit);
  for (const def of project.components) walk(def.root, visit);
  return count;
}
