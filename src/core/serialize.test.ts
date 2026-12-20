import { describe, expect, it } from 'vitest';
import pageFixture from './__fixtures__/page.json?raw';
import projectFixture from './__fixtures__/project.json?raw';
import { assertValidPrintFormat, createPage, createProject, DEFAULT_CANVAS_RATIOS, DEFAULT_TOKENS, printFormatLabel } from './project';
import {
  parseComponentFile,
  parseDocument,
  parsePage,
  parseProject,
  serializeComponentFile,
  serializeDocument,
  serializePage,
  serializeProject,
} from './serialize';
import type { ComponentDef, ProjectFile } from './types';

const readFixture = (name: string) => (name === 'project.json' ? projectFixture : pageFixture);

function mutateProjectFile(text: string, mutate: (data: Record<string, unknown>) => void): string {
  const data = JSON.parse(text) as Record<string, unknown>;
  mutate(data);
  return JSON.stringify(data);
}

const componentDef: ComponentDef = {
  id: 'card',
  name: 'Card',
  root: {
    id: 'r',
    type: 'stack',
    name: 'Card',
    props: { padding: '16px' },
    children: [],
  },
  exposedProps: ['padding'],
  slots: [],
};

describe('project/page fixture round-trip', () => {
  it('parses the fixture project and serializes identically (deep-equal)', () => {
    const parsed = parseProject(readFixture('project.json'));
    expect(parsed.name).toBe('Fixture site');
    expect(parsed.components[0].slots).toEqual([{ name: 'body', label: 'Body' }]);
    const serialized = serializeProject(parsed);
    expect(parseProject(serialized)).toEqual(parsed);
    expect(serializeProject(parseProject(serialized))).toBe(serialized);
  });

  it('parses the fixture page and serializes identically (deep-equal)', () => {
    const parsed = parsePage(readFixture('page.json'));
    expect(parsed.root.children[0].overrides).toEqual({ tablet: { 'font-size': '24px' } });
    expect(parsed.root.props['background-color']).toEqual({ token: 'color/primary' });
    expect(parsePage(serializePage(parsed))).toEqual(parsed);
  });

  it('omits optional fields instead of writing null', () => {
    const serialized = serializeProject(parseProject(readFixture('project.json')));
    expect(serialized).not.toContain('null');
    expect(serialized).not.toContain('"description"');
    expect(serialized).not.toContain('"socialImage"');
  });

  it('serializes fixtures byte-identically (modulo trailing newline)', () => {
    expect(serializeProject(parseProject(readFixture('project.json')))).toBe(
      readFixture('project.json').trimEnd(),
    );
    expect(serializePage(parsePage(readFixture('page.json')))).toBe(readFixture('page.json').trimEnd());
  });

  it('sorts breakpoints on serialize', () => {
    const project = parseProject(readFixture('project.json'));
    const shuffled: ProjectFile = {
      ...project,
      breakpoints: [...project.breakpoints].reverse(),
    };
    const reparsed = parseProject(serializeProject(shuffled));
    expect(reparsed.breakpoints.map((b) => b.width)).toEqual([375, 768, 1280]);
  });
});

describe('version and shape rejection', () => {
  it('rejects unknown project and page versions', () => {
    expect(() =>
      parseProject(mutateProjectFile(readFixture('project.json'), (d) => (d.version = 2))),
    ).toThrow(/version/);
    const page = JSON.parse(readFixture('page.json')) as Record<string, unknown>;
    page.version = 99;
    expect(() => parsePage(JSON.stringify(page))).toThrow(/version/);
    expect(() => parseProject('not json')).toThrow();
  });

  it('rejects missing required project fields and duplicate pages', () => {
    expect(() =>
      parseProject(mutateProjectFile(readFixture('project.json'), (d) => delete d.id)),
    ).toThrow(/id/);
    expect(() =>
      parseProject(
        mutateProjectFile(readFixture('project.json'), (d) => {
          d.pages = [
            { id: 'home', slug: '' },
            { id: 'home', slug: 'about' },
          ];
        }),
      ),
    ).toThrow(/duplicate page id/);
    expect(() =>
      parseProject(
        mutateProjectFile(readFixture('project.json'), (d) => {
          d.pages = [
            { id: 'a', slug: 'about' },
            { id: 'b', slug: 'about' },
          ];
        }),
      ),
    ).toThrow(/duplicate page slug/);
  });

  it('strips unknown top-level fields', () => {
    const parsed = parseProject(
      mutateProjectFile(readFixture('project.json'), (d) => (d.futureField = { x: 1 })),
    );
    expect(serializeProject(parsed)).not.toContain('futureField');
  });

  it('rejects duplicate node ids, token ids, CSS-var collisions and invalid slugs', () => {
    const page = JSON.parse(readFixture('page.json')) as { root: { children: { id: string }[] } };
    const dupNode = { ...page, root: { ...page.root, children: [{ ...page.root.children[0] }, { ...page.root.children[0] }] } };
    expect(() => parsePage(JSON.stringify(dupNode))).toThrow(/duplicate node id/);

    expect(() =>
      parseProject(
        mutateProjectFile(readFixture('project.json'), (d) => {
          (d.tokens as { tokens: unknown[] }[])[0].tokens.push({ id: 'color/primary', name: 'Dup', value: '#000' });
        }),
      ),
    ).toThrow(/duplicate token id/);
    expect(() =>
      parseProject(
        mutateProjectFile(readFixture('project.json'), (d) => {
          (d.tokens as { tokens: unknown[] }[])[0].tokens.push({ id: 'color-primary', name: 'Collide', value: '#000' });
        }),
      ),
    ).toThrow(/duplicate token CSS variable/);
    expect(() =>
      parseProject(mutateProjectFile(readFixture('project.json'), (d) => (d.pages = [{ id: 'x', slug: '../evil' }]))),
    ).toThrow(/Invalid slug/);
  });

  it('rejects present-but-wrong-type fields instead of coercing them', () => {
    expect(() =>
      parseProject(
        mutateProjectFile(readFixture('project.json'), (d) => {
          (d.breakpoints as Record<string, unknown>[])[0].enabled = 'yes';
        }),
      ),
    ).toThrow(/enabled/);
    const page = JSON.parse(readFixture('page.json')) as Record<string, unknown>;
    expect(() => parsePage(JSON.stringify({ ...page, title: 42 }))).toThrow(/title/);
    const badChildren = {
      ...(JSON.parse(readFixture('page.json')) as { root: Record<string, unknown> }),
      root: { ...(JSON.parse(readFixture('page.json')) as { root: Record<string, unknown> }).root, children: null },
    };
    expect(() => parsePage(JSON.stringify(badChildren))).toThrow(/children/);
  });

  it('rejects invalid nodes: non-array children and non-token object values', () => {
    const page = JSON.parse(readFixture('page.json')) as {
      root: { children: unknown; props: Record<string, unknown> };
    };
    const badChildren = { ...page, root: { ...page.root, children: {} } };
    expect(() => parsePage(JSON.stringify(badChildren))).toThrow(/children/);
    const badValue = { ...page, root: { ...page.root, props: { x: { nope: true } } } };
    expect(() => parsePage(JSON.stringify(badValue))).toThrow(/Invalid property value/);
    const nullValue = { ...page, root: { ...page.root, props: { x: null } } };
    expect(() => parsePage(JSON.stringify(nullValue))).toThrow(/Invalid property value/);
  });
});

describe('created project/page defaults', () => {
  it('creates a versioned project with documented defaults', () => {
    const project = createProject({ name: 'Mine' });
    expect(project.version).toBe(1);
    expect(project.settings).toEqual({ language: 'en' });
    expect(project.breakpoints.map((b) => b.width)).toEqual([375, 768, 1280, 1536]);
    expect(project.canvasRatios).toEqual(DEFAULT_CANVAS_RATIOS);
    expect(project.tokens).toEqual(DEFAULT_TOKENS); // starter set (SPEC-0002 Q6)
    expect(project.components).toEqual([]);
    expect(project.pages).toEqual([]);
    expect(parseProject(serializeProject(project))).toEqual(project);
  });

  it('creates a page with metadata defaults and an empty page root', () => {
    const page = createPage({ name: 'About' });
    expect(page).toMatchObject({ version: 1, name: 'About', slug: '', title: 'About', description: '' });
    expect(page.root.type).toBe('page');
    expect(parsePage(serializePage(page))).toEqual(page);
  });

  it('round-trips a standalone component file for cross-project reuse', () => {
    const json = serializeComponentFile(componentDef);
    expect(JSON.parse(json)).toMatchObject({ version: 1 });
    expect(parseComponentFile(json)).toEqual(componentDef);
    expect(() => parseComponentFile(JSON.stringify({ version: 2, component: componentDef }))).toThrow(
      /version/,
    );
  });
});

describe('legacy BuilderDocument round-trip', () => {
  it('still serializes and parses the single-document format', () => {
    const doc = {
      version: 1 as const,
      name: 'Legacy',
      updatedAt: '2026-01-01T00:00:00.000Z',
      root: { id: 'root', type: 'page', name: 'Page', props: {}, children: [] },
    };
    expect(parseDocument(serializeDocument(doc))).toEqual(doc);
    expect(() => parseDocument(JSON.stringify({ ...doc, version: 2 }))).toThrow(/Not a Website Builder/);
  });
});

describe('print pages (SPEC-0007 R5)', () => {
  const a4 = { widthMm: 210, heightMm: 297, orientation: 'portrait' as const, marginMm: 10 };

  it('validates print formats (bounds, margin, orientation consistency)', () => {
    expect(() => assertValidPrintFormat(a4)).not.toThrow();
    expect(() => assertValidPrintFormat({ ...a4, widthMm: 10 })).toThrow(/WidthMm|widthMm/);
    expect(() => assertValidPrintFormat({ ...a4, marginMm: 200 })).toThrow(/marginMm/);
    expect(() => assertValidPrintFormat({ ...a4, orientation: 'landscape' })).toThrow(/landscape/);
    expect(() => assertValidPrintFormat({ widthMm: 297, heightMm: 210, orientation: 'portrait', marginMm: 0 })).toThrow(
      /portrait/,
    );
    expect(printFormatLabel(a4)).toBe('A4 portrait');
    expect(printFormatLabel({ widthMm: 100, heightMm: 150, orientation: 'portrait', marginMm: 0 })).toBe('Custom');
  });

  it('round-trips a print page through serialize/parse', () => {
    const page = createPage({ name: 'Gig flyer', slug: 'gig-flyer', kind: 'print', printFormat: a4 });
    const parsed = parsePage(serializePage(page));
    expect(parsed.kind).toBe('print');
    expect(parsed.printFormat).toEqual(a4);
    expect(serializePage(parsed)).toBe(serializePage(page));
  });

  it('rejects malformed print fields in files', () => {
    const page = createPage({ name: 'Flyer', slug: 'flyer', kind: 'print', printFormat: a4 });
    const asJson = (mutate: (data: Record<string, unknown>) => void) => {
      const data = JSON.parse(serializePage(page)) as Record<string, unknown>;
      mutate(data);
      return JSON.stringify(data);
    };
    expect(() => parsePage(asJson((d) => { delete d.printFormat; }))).toThrow(/printFormat/);
    expect(() => parsePage(asJson((d) => { d.kind = 'web'; }))).toThrow(/printFormat.*requires kind/);
    expect(() => parsePage(asJson((d) => { d.kind = 'poster'; }))).toThrow(/kind/);
    expect(() =>
      parsePage(asJson((d) => { (d.printFormat as Record<string, unknown>).widthMm = 5; })),
    ).toThrow(/widthMm/);
    expect(() => createPage({ name: 'X', slug: 'x', printFormat: a4 })).toThrow(/requires kind/);
    expect(() => createPage({ name: 'X', slug: 'x', kind: 'print' })).toThrow(/printFormat/);
  });

  it('keeps web pages byte-identical (no kind/format keys emitted)', () => {
    const page = createPage({ name: 'About', slug: 'about' });
    const text = serializePage(page);
    expect(text).not.toContain('"kind"');
    expect(text).not.toContain('"printFormat"');
    expect(parsePage(text).kind).toBeUndefined();
  });
});

describe('shared chrome + nav fields (SPEC-0006 R4/R5)', () => {
  it('round-trips project chrome, entry nav fields and page opt-outs', () => {
    const home = createPage({ id: 'home', name: 'Home', slug: '' });
    home.chrome = { footer: false };
    const project = createProject({
      id: 'p',
      name: 'S',
      pages: [
        { id: 'home', slug: '', navLabel: 'Start' },
        { id: 'about', slug: 'about', navHidden: true },
      ],
    });
    project.chrome = { headerId: 'site-header', footerId: 'site-footer' };
    const parsedProject = parseProject(serializeProject(project));
    expect(parsedProject.chrome).toEqual({ headerId: 'site-header', footerId: 'site-footer' });
    expect(parsedProject.pages[0].navLabel).toBe('Start');
    expect(parsedProject.pages[1].navHidden).toBe(true);
    expect(serializeProject(parsedProject)).toBe(serializeProject(project));
    expect(parsePage(serializePage(home)).chrome).toEqual({ footer: false });
  });

  it('rejects malformed chrome fields', () => {
    const project = createProject({ id: 'p', name: 'S', pages: [{ id: 'home', slug: '' }] });
    project.chrome = { headerId: 'h' };
    const mutateProject = (fn: (data: Record<string, unknown>) => void) => {
      const data = JSON.parse(serializeProject(project)) as Record<string, unknown>;
      fn(data);
      return JSON.stringify(data);
    };
    expect(() =>
      parseProject(mutateProject((d) => { (d.chrome as Record<string, unknown>).headerId = 42; })),
    ).toThrow(/chrome/);
    const home = createPage({ id: 'home', name: 'Home', slug: '' });
    home.chrome = { footer: false };
    const mutatePage = (fn: (data: Record<string, unknown>) => void) => {
      const data = JSON.parse(serializePage(home)) as Record<string, unknown>;
      fn(data);
      return JSON.stringify(data);
    };
    expect(() =>
      parsePage(mutatePage((d) => { (d.chrome as Record<string, unknown>).footer = 'yes'; })),
    ).toThrow(/chrome/);
  });

  it('omits chrome keys entirely when unset', () => {
    const project = createProject({ id: 'p', name: 'S', pages: [{ id: 'home', slug: '' }] });
    expect(serializeProject(project)).not.toContain('"chrome"');
    expect(serializeProject(project)).not.toContain('"navLabel"');
  });
});
