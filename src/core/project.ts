import { DEFAULT_BREAKPOINTS } from './breakpoints';
import { createNode, uid } from './document';
import type { CanvasRatio, PageFile, ProjectFile } from './types';

/** Project/page factories (SPEC-0001 req 5). Pure data; no editor UI. */

export const DEFAULT_CANVAS_RATIOS: CanvasRatio[] = [
  { id: '16-9', label: '16:9', ratio: 16 / 9 },
  { id: '4-3', label: '4:3', ratio: 4 / 3 },
  { id: '1-1', label: '1:1', ratio: 1 },
];

export function createProject(options: { name?: string; id?: string } = {}): ProjectFile {
  return {
    version: 1,
    id: options.id ?? uid(),
    name: options.name ?? 'Untitled site',
    settings: { language: 'en' },
    breakpoints: DEFAULT_BREAKPOINTS.map((bp) => ({ ...bp })),
    canvasRatios: DEFAULT_CANVAS_RATIOS.map((ratio) => ({ ...ratio })),
    tokens: [],
    components: [],
    pages: [],
  };
}

export function createPage(
  options: { name?: string; slug?: string; title?: string; description?: string; id?: string } = {},
): PageFile {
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
