// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import { createNode } from './document';
import { createPage, createProject } from './project';
import { expandCollectionTemplate, boundFieldIds, BIND_FIELD_PROPERTY } from './collections';
import { parsePage, parseProject, serializePage, serializeProject } from './serialize';
import { exportSite } from '../render/site';
import type { CollectionDef, PageFile, ProjectFile } from './types';

registerBuiltinNodes();

const collection: CollectionDef = {
  id: 'posts',
  name: 'Blog posts',
  fields: [
    { id: 'title', label: 'Title', type: 'text', required: true },
    { id: 'body', label: 'Body', type: 'longtext' },
    { id: 'hero', label: 'Hero image', type: 'image' },
  ],
  items: [
    { id: 'i1', slug: 'hello-world', fields: { title: 'Hello World', body: 'First post body', hero: 'assets/hello.jpg' } },
    { id: 'i2', slug: 'second-post', fields: { title: 'Second', body: 'Another body' } },
  ],
};

function templatePage(): PageFile {
  const page = createPage({ id: 'tpl', name: 'Post template', slug: 'blog', title: '{{title}}', collectionId: 'posts' });
  const heading = { ...createNode('heading'), props: { ...createNode('heading').props, text: 'Placeholder heading', [BIND_FIELD_PROPERTY]: 'title' } };
  const para = { ...createNode('paragraph'), props: { ...createNode('paragraph').props, text: 'Placeholder body', [BIND_FIELD_PROPERTY]: 'body' } };
  const img = { ...createNode('image'), props: { ...createNode('image').props, src: 'assets/placeholder.jpg', [BIND_FIELD_PROPERTY]: 'hero' } };
  page.root.children = [heading, para, img];
  return page;
}

function projectWith(...pages: PageFile[]): { project: ProjectFile; pages: Record<string, PageFile> } {
  const project = createProject({ name: 'Blog', pages: pages.map((p) => ({ id: p.id, slug: p.slug })) });
  project.collections = [collection];
  project.assets = [{ path: 'assets/hello.jpg', name: 'hello.jpg', size: 3 }];
  return { project, pages: Object.fromEntries(pages.map((p) => [p.id, p])) };
}

describe('collection template expansion (M10)', () => {
  it('generates one page per item with content and image bindings replaced', () => {
    const template = templatePage();
    const { project } = projectWith(template);
    const { pages, warnings } = expandCollectionTemplate(project, template);
    expect(warnings).toEqual([]);
    expect(pages.map((p) => p.slug)).toEqual(['blog/hello-world', 'blog/second-post']);
    expect(pages.map((p) => p.title)).toEqual(['Hello World', 'Second']);
    const [heading, para, img] = pages[0].root.children;
    expect(heading.props.text).toBe('Hello World');
    expect(para.props.text).toBe('First post body');
    expect(img.props.src).toBe('assets/hello.jpg');
    // Template tree is not mutated.
    expect(template.root.children[0].props.text).toBe('Placeholder heading');
    expect(boundFieldIds(template.root)).toEqual(['title', 'body', 'hero']);
  });

  it('warns and skips items whose generated slug collides', () => {
    const template = templatePage();
    const { project } = projectWith(template);
    const { pages, warnings } = expandCollectionTemplate(project, template, new Set(['blog/hello-world']));
    expect(pages.map((p) => p.slug)).toEqual(['blog/second-post']);
    expect(warnings.join(' ')).toContain('collides');
  });

  it('warns for unknown bound fields and missing collections', () => {
    const template = templatePage();
    template.root.children[0] = {
      ...template.root.children[0],
      props: { ...template.root.children[0].props, [BIND_FIELD_PROPERTY]: 'nope' },
    };
    const { project } = projectWith(template);
    const { warnings } = expandCollectionTemplate(project, template);
    expect(warnings.join(' ')).toContain('unknown collection field "nope"');
    const missing = expandCollectionTemplate({ ...project, collections: [] }, templatePage());
    expect(missing.pages).toEqual([]);
    expect(missing.warnings.join(' ')).toContain('missing collection');
  });
});

describe('collection serialization (M10)', () => {
  it('round-trips collections and template bindings', () => {
    const template = templatePage();
    const { project } = projectWith(template);
    const parsedProject = parseProject(serializeProject(project));
    expect(parsedProject.collections).toEqual([collection]);
    const parsedPage = parsePage(serializePage(template));
    expect(parsedPage.collectionTemplate).toEqual({ collectionId: 'posts' });
    expect(parsedPage.root.children[0].props[BIND_FIELD_PROPERTY]).toBe('title');
  });

  it('keeps collection-free projects byte-identical (no collections key)', () => {
    const page = createPage({ id: 'home', slug: '' });
    const project = createProject({ name: 'Plain', pages: [{ id: 'home', slug: '' }] });
    expect(serializeProject(project)).not.toContain('"collections"');
    expect(serializePage(page)).not.toContain('collectionTemplate');
    // bind-field defaults to '' on new nodes, like other universal props
    // (e.g. id); only a set binding is meaningful.
    expect(serializePage(page)).not.toContain('"bind-field": "title"');
  });

  it('rejects malformed collections with named errors', () => {
    const { project } = projectWith(templatePage());
    const mutate = (fn: (p: Record<string, any>) => void) => {
      const raw = JSON.parse(serializeProject(project)) as Record<string, any>;
      fn(raw);
      return () => parseProject(JSON.stringify(raw));
    };
    expect(mutate((p) => { p.collections[0].fields[0].type = 'richtext'; })).toThrow(/"type" must be one of/);
    expect(mutate((p) => { p.collections[0].items[0].slug = 'a/b'; })).toThrow(/single segment/);
    expect(mutate((p) => { p.collections[0].items[1].slug = 'hello-world'; })).toThrow(/duplicate collection item slug/);
    expect(mutate((p) => { p.collections[0].items[0].fields.unknown = 'x'; })).toThrow(/unknown field "unknown"/);
  });

  it('rejects print pages marked as templates', () => {
    const print = createPage({
      id: 'flyer',
      slug: 'flyer',
      kind: 'print',
      printFormat: { widthMm: 210, heightMm: 297, orientation: 'portrait', marginMm: 10 },
    });
    const raw = JSON.parse(serializePage(print)) as Record<string, any>;
    raw.collectionTemplate = { collectionId: 'posts' };
    expect(() => parsePage(JSON.stringify(raw))).toThrow(/print pages cannot be collection templates/);
  });
});

describe('collection export integration (M10)', () => {
  it('exports generated item pages, excludes the template, and includes items in the sitemap', () => {
    const home = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home' });
    home.root.children = [{ ...createNode('heading'), props: { ...createNode('heading').props, text: 'Welcome' } }];
    const template = templatePage();
    const { project, pages } = projectWith(home, template);
    project.settings.baseUrl = 'https://example.com/';
    const { files } = exportSite(project, pages, { 'assets/hello.jpg': new Uint8Array([1, 2, 3]) });
    expect(files['blog/hello-world/index.html']).toBeTruthy();
    expect(files['blog/second-post/index.html']).toBeTruthy();
    expect(files['blog/index.html']).toBeUndefined();
    const hello = files['blog/hello-world/index.html'] as string;
    expect(hello).toContain('Hello World');
    expect(hello).toContain('First post body');
    expect(hello).toContain('assets/hello.jpg');
    expect(hello).not.toContain('Placeholder');
    const sitemap = files['sitemap.xml'] as string;
    expect(sitemap).toContain('<loc>https://example.com/blog/hello-world/</loc>');
    expect(sitemap).not.toContain('<loc>https://example.com/blog/</loc>');
  });
});
