import { describe, expect, it } from 'vitest';
import { createPage, createProject } from './project';
import { filesToProject, pageFilePath, projectToFiles, snapshotKey, type ProjectBundle } from './projectFiles';
import { registerBuiltinNodes } from '../elements';

registerBuiltinNodes();

const enc = new TextEncoder();

function sampleBundle(): ProjectBundle {
  const home = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home title' });
  const about = createPage({ id: 'about', name: 'About', slug: 'about', title: 'About' });
  const project = createProject({ id: 'p', name: 'Site', pages: [{ id: 'home', slug: '' }, { id: 'about', slug: 'about' }] });
  project.assets = [{ path: 'assets/logo.png', name: 'logo.png', hash: 'deadbeef', size: 3 }];
  return { project, pages: { home, about }, assets: { 'assets/logo.png': enc.encode('PNG') } };
}

function toBytesTree(files: Record<string, string | Uint8Array>): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(files)) {
    out[path] = typeof content === 'string' ? enc.encode(content) : content;
  }
  return out;
}

describe('project file tree', () => {
  it('lays out home as pages/index.json and nested slugs as paths', () => {
    expect(pageFilePath('')).toBe('pages/index.json');
    expect(pageFilePath('blog/post')).toBe('pages/blog/post.json');
    const files = projectToFiles(sampleBundle());
    expect(Object.keys(files).sort()).toEqual([
      'assets/logo.png',
      'pages/about.json',
      'pages/index.json',
      'project.json',
    ]);
    expect(String(files['project.json'])).toContain('"assets"');
  });

  it('round-trips bundle -> files -> bundle', () => {
    const bundle = sampleBundle();
    const back = filesToProject(toBytesTree(projectToFiles(bundle)));
    expect(back.project.id).toBe('p');
    expect(back.pages.about.title).toBe('About');
    expect(back.assets['assets/logo.png']).toEqual(enc.encode('PNG'));
    expect(back.project.assets?.[0]).toMatchObject({ path: 'assets/logo.png', hash: 'deadbeef', size: 3 });
    expect(snapshotKey(back.project, back.pages)).toBe(snapshotKey(bundle.project, bundle.pages));
  });

  it('blocks a faithful save when a manifest asset lacks bytes (Q33)', () => {
    const bundle = sampleBundle();
    bundle.assets = {};
    expect(() => projectToFiles(bundle)).toThrow(/assets\/logo\.png/);
  });

  it('unwraps one top-level folder', () => {
    const inner = toBytesTree(projectToFiles(sampleBundle()));
    const wrapped: Record<string, Uint8Array> = {};
    for (const [path, bytes] of Object.entries(inner)) wrapped[`mysite/${path}`] = bytes;
    const back = filesToProject(wrapped);
    expect(back.project.name).toBe('Site');
    expect(Object.keys(back.pages).sort()).toEqual(['about', 'home']);
  });

  it('derives manifest entries for unlisted asset files and keeps byte-less entries listed', () => {
    const bundle = sampleBundle();
    const files = toBytesTree(projectToFiles(bundle));
    files['assets/extra.jpg'] = enc.encode('JPG');
    delete files['assets/logo.png'];
    const back = filesToProject(files, { hashes: { 'assets/extra.jpg': 'cafe' } });
    expect(back.assets['assets/logo.png']).toBeUndefined();
    expect(back.project.assets?.map((a) => a.path)).toContain('assets/logo.png');
    expect(back.project.assets?.find((a) => a.path === 'assets/extra.jpg')).toMatchObject({
      name: 'extra.jpg',
      hash: 'cafe',
      size: 3,
    });
  });

  it('rejects missing page files and mismatched entries', () => {
    const files = toBytesTree(projectToFiles(sampleBundle()));
    delete files['pages/about.json'];
    expect(() => filesToProject(files)).toThrow(/pages\/about\.json/);
  });

  it('throws when home slug and index slug collide on pages/index.json (review major 5)', () => {
    const bundle = sampleBundle();
    const index = createPage({ id: 'idx', name: 'Index', slug: 'index', title: 'Index' });
    bundle.project.pages = [
      { id: 'home', slug: '' },
      { id: 'idx', slug: 'index' },
    ];
    bundle.pages.idx = index;
    expect(() => projectToFiles(bundle)).toThrow(/pages\/index\.json/);
    // And the parser rejects the same shape in project.json.
    const files = toBytesTree(projectToFiles(sampleBundle()));
    const projectJson = JSON.parse(new TextDecoder().decode(files['project.json'])) as { pages: unknown[] };
    projectJson.pages.push({ id: 'idx', slug: 'index' });
    files['project.json'] = enc.encode(JSON.stringify(projectJson));
    expect(() => filesToProject(files)).toThrow(/pages\/index\.json/);
  });

  it('skips junk asset files instead of failing the whole open (review minor 8)', () => {
    const files = toBytesTree(projectToFiles(sampleBundle()));
    files['assets/.DS_Store'] = enc.encode('junk');
    files['assets/._logo.png'] = enc.encode('junk');
    const back = filesToProject(files);
    expect(back.assets['assets/.DS_Store']).toBeUndefined();
    expect(back.assets['assets/logo.png']).toBeDefined();
  });

  it('snapshotKey includes present-asset state (review minor 15)', () => {
    const bundle = sampleBundle();
    const without = snapshotKey(bundle.project, bundle.pages, []);
    const withBytes = snapshotKey(bundle.project, bundle.pages, ['assets/logo.png']);
    expect(withBytes).not.toBe(without);
  });

  it('snapshotKey changes when content changes', () => {
    const bundle = sampleBundle();
    const before = snapshotKey(bundle.project, bundle.pages);
    bundle.pages.home.title = 'Changed';
    expect(snapshotKey(bundle.project, bundle.pages)).not.toBe(before);
  });
});
