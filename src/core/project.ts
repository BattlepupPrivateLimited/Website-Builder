import { DEFAULT_BREAKPOINTS } from './breakpoints';
import { createNode, uid } from './document';
import type { BuilderDocument, CanvasRatio, PageFile, ProjectFile } from './types';

/** Project/page factories (SPEC-0001 req 5). Pure data; no editor UI. */

const SLUG_SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Slugs are lowercase hyphenated paths: `""` for home, `"about"`, `"blog/post"`.
 * Rejects traversal (`../`), leading/trailing slashes and empty segments —
 * slugs become file paths under `pages/` in M4 IO (DATA_MODEL).
 */
export function assertValidSlug(slug: string): void {
  if (slug === '') return;
  const valid = slug.split('/').every((segment) => SLUG_SEGMENT.test(segment));
  if (!valid) throw new Error(`Invalid slug: "${slug}". Expected lowercase hyphenated segments joined by "/".`);
}

export const DEFAULT_CANVAS_RATIOS: CanvasRatio[] = [
  { id: '16-9', label: '16:9', ratio: 16 / 9 },
  { id: '4-3', label: '4:3', ratio: 4 / 3 },
  { id: '1-1', label: '1:1', ratio: 1 },
];

export function createProject(
  options: { name?: string; id?: string; pages?: ProjectFile['pages'] } = {},
): ProjectFile {
  return {
    version: 1,
    id: options.id ?? uid(),
    name: options.name ?? 'Untitled site',
    settings: { language: 'en' },
    breakpoints: DEFAULT_BREAKPOINTS.map((bp) => ({ ...bp })),
    canvasRatios: DEFAULT_CANVAS_RATIOS.map((ratio) => ({ ...ratio })),
    tokens: [],
    components: [],
    pages: options.pages ?? [],
  };
}

/** Wrap a pre-M2 single document as a one-page project (storage migration). */
export function migrateLegacyDocument(document: BuilderDocument): {
  project: ProjectFile;
  pages: Record<string, PageFile>;
} {
  const page: PageFile = {
    version: 1,
    id: uid(),
    name: document.name,
    slug: '',
    title: document.name,
    description: '',
    root: document.root,
  };
  const project = createProject({ name: document.name, pages: [{ id: page.id, slug: '' }] });
  return { project, pages: { [page.id]: page } };
}

export function createPage(
  options: { name?: string; slug?: string; title?: string; description?: string; id?: string } = {},
): PageFile {
  assertValidSlug(options.slug ?? '');
  const name = options.name ?? 'Untitled page';
  return {
    version: 1,
    id: options.id ?? uid(),
    name,
    slug: options.slug ?? '',
    title: options.title ?? name,
    description: options.description ?? '',
    root: createNode('page', { name: 'Page' }),
  };
}
