import { describe, expect, it } from 'vitest';
import pageFixture from './__fixtures__/page.json?raw';
import projectFixture from './__fixtures__/project.json?raw';
import { createPage, createProject, DEFAULT_CANVAS_RATIOS } from './project';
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
    expect(project.tokens).toEqual([]);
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
