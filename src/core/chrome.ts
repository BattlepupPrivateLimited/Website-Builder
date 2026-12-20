import { createInstance } from './components';
import type { PageFile, ProjectFile, SceneNode } from './types';

/**
 * Shared chrome composition (SPEC-0006 R4/M7.6): wraps a page root with the
 * project header/footer component instances so canvas (Viewport) and
 * export (expandPage) render identical trees. Print designs never carry
 * site chrome. Unknown component ids are reported via `missing` (export
 * warns; canvas skips silently) — never thrown.
 */

export interface ChromeComposition {
  root: SceneNode;
  missing: string[];
}

export function composeChrome(
  project: ProjectFile,
  page: PageFile,
  root: SceneNode,
  newId: () => string,
): ChromeComposition {
  if (page.kind === 'print') return { root, missing: [] };
  const missing: string[] = [];
  const make = (componentId: string | undefined): SceneNode | null => {
    if (!componentId) return null;
    const def = project.components.find((d) => d.id === componentId);
    if (!def) {
      if (!missing.includes(componentId)) missing.push(componentId);
      return null;
    }
    return createInstance(def, { id: newId() });
  };
  const header = page.chrome?.header === false ? null : make(project.chrome?.headerId);
  const footer = page.chrome?.footer === false ? null : make(project.chrome?.footerId);
  if (!header && !footer) return { root, missing };
  return {
    root: {
      ...root,
      children: [...(header ? [header] : []), ...root.children, ...(footer ? [footer] : [])],
    },
    missing,
  };
}
