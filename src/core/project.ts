import { DEFAULT_BREAKPOINTS } from './breakpoints';
import { createNode, uid } from './document';
import type { BuilderDocument, CanvasRatio, PageFile, PrintFormat, ProjectFile } from './types';

export type { PrintFormat } from './types';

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

/** Print sheet presets (SPEC-0007 R5/R6): explicit mm, orientation baked in. */
export const PRINT_PRESETS: readonly { id: string; label: string; widthMm: number; heightMm: number; orientation: PrintFormat['orientation'] }[] = [
  { id: 'a4-portrait', label: 'A4 portrait', widthMm: 210, heightMm: 297, orientation: 'portrait' },
  { id: 'a4-landscape', label: 'A4 landscape', widthMm: 297, heightMm: 210, orientation: 'landscape' },
  { id: 'letter-portrait', label: 'Letter portrait', widthMm: 215.9, heightMm: 279.4, orientation: 'portrait' },
  { id: 'letter-landscape', label: 'Letter landscape', widthMm: 279.4, heightMm: 215.9, orientation: 'landscape' },
];

export const PRINT_MARGIN_OPTIONS: readonly number[] = [0, 10, 15, 20];

/** Human label for a print format: preset name when it matches, else Custom. */
export function printFormatLabel(format: PrintFormat): string {
  const preset = PRINT_PRESETS.find(
    (p) =>
      p.orientation === format.orientation &&
      Math.abs(p.widthMm - format.widthMm) < 0.05 &&
      Math.abs(p.heightMm - format.heightMm) < 0.05,
  );
  return preset ? preset.label : 'Custom';
}

/**
 * Print formats are explicit millimetre sizes (SPEC-0007 R5): both edges
 * finite and in [20, 2000]mm, orientation consistent with the dimensions
 * (portrait = taller than wide, landscape = wider — squares are portrait),
 * margin a non-negative safe inset smaller than half the smaller edge.
 */
export function assertValidPrintFormat(format: PrintFormat): void {
  const { widthMm, heightMm, orientation, marginMm } = format;
  for (const [field, value] of [
    ['widthMm', widthMm],
    ['heightMm', heightMm],
  ] as const) {
    if (!Number.isFinite(value) || value < 20 || value > 2000) {
      throw new Error(`Invalid print ${field}: ${value}. Expected 20–2000mm.`);
    }
  }
  if (!Number.isFinite(marginMm) || marginMm < 0 || marginMm >= Math.min(widthMm, heightMm) / 2) {
    throw new Error(`Invalid print marginMm: ${marginMm}. Expected 0 to under half the smaller edge.`);
  }
  if (orientation === 'portrait' && heightMm < widthMm) {
    throw new Error('Print orientation "portrait" requires height >= width.');
  }
  if (orientation === 'landscape' && widthMm <= heightMm) {
    throw new Error('Print orientation "landscape" requires width > height.');
  }
}

export const DEFAULT_CANVAS_RATIOS: CanvasRatio[] = [
  { id: '16-9', label: '16:9', ratio: 16 / 9 },
  { id: '4-3', label: '4:3', ratio: 4 / 3 },
  { id: '1-1', label: '1:1', ratio: 1 },
];

/**
 * Starter token set for new projects (SPEC-0002, Q6): values taken from the
 * editor's own DESIGN_SYSTEM palette so the token picker is never empty on
 * first run. Existing projects keep whatever tokens they already have.
 */
export const DEFAULT_TOKENS: ProjectFile['tokens'] = [
  {
    id: 'color',
    name: 'Color',
    tokens: [
      { id: 'color/primary', name: 'Primary', value: '#7b6cf6', type: 'color', description: 'Brand accent' },
      { id: 'color/background', name: 'Background', value: '#ffffff', type: 'color' },
      { id: 'color/text', name: 'Text', value: '#1b1e28', type: 'color' },
    ],
  },
  {
    id: 'spacing',
    name: 'Spacing',
    tokens: [{ id: 'spacing/md', name: 'Medium', value: '16px', type: 'spacing' }],
  },
  {
    id: 'radius',
    name: 'Radius',
    tokens: [{ id: 'radius/md', name: 'Medium', value: '8px', type: 'radius' }],
  },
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
    tokens: DEFAULT_TOKENS.map((group) => ({ ...group, tokens: group.tokens.map((t) => ({ ...t })) })),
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
  options: {
    name?: string;
    slug?: string;
    title?: string;
    description?: string;
    id?: string;
    kind?: PageFile['kind'];
    printFormat?: PrintFormat;
    collectionId?: string;
  } = {},
): PageFile {
  assertValidSlug(options.slug ?? '');
  let printFormat: PrintFormat | undefined;
  if (options.kind === 'print') {
    if (!options.printFormat) throw new Error('Print pages require a printFormat.');
    assertValidPrintFormat(options.printFormat);
    printFormat = { ...options.printFormat };
  } else if (options.printFormat) {
    throw new Error('printFormat requires kind "print".');
  }
  if (options.collectionId !== undefined && options.kind === 'print') {
    throw new Error('Print pages cannot be collection templates.');
  }
  const name = options.name ?? 'Untitled page';
  const page: PageFile = {
    version: 1,
    id: options.id ?? uid(),
    name,
    slug: options.slug ?? '',
    title: options.title ?? name,
    description: options.description ?? '',
    root: createNode('page', { name: 'Body' }),
  };
  if (printFormat) {
    page.kind = 'print';
    page.printFormat = printFormat;
  }
  if (options.collectionId !== undefined) {
    page.collectionTemplate = { collectionId: options.collectionId };
  }
  return page;
}
