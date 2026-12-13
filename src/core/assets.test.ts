import { describe, expect, it } from 'vitest';
import {
  collectAssetReferenceCounts,
  normalizeAssetRef,
  planAssetImport,
  relativizeAssetRef,
  removeAssetEntry,
  sanitizeAssetFileName,
} from './assets';
import { createNode } from './document';
import { createPage, createProject } from './project';
import { registerBuiltinNodes } from '../elements';
import type { AssetEntry } from './types';

registerBuiltinNodes();

describe('asset import planning', () => {
  it('dedupes by hash+size even under a different original name', () => {
    const existing: AssetEntry[] = [{ path: 'assets/photo.jpg', name: 'photo.jpg', hash: 'abc', size: 10 }];
    const planned = planAssetImport(existing, { name: 'other-name.jpg', size: 10, hash: 'abc' });
    expect(planned.deduped).toBe(true);
    expect(planned.entry.path).toBe('assets/photo.jpg');
  });

  it('suffixes collisions before the extension for different content', () => {
    const existing: AssetEntry[] = [
      { path: 'assets/photo.jpg', name: 'photo.jpg', hash: 'a', size: 1 },
      { path: 'assets/photo-1.jpg', name: 'photo.jpg', hash: 'b', size: 2 },
    ];
    const planned = planAssetImport(existing, { name: 'photo.jpg', size: 3, hash: 'c' });
    expect(planned.deduped).toBe(false);
    expect(planned.entry.path).toBe('assets/photo-2.jpg');
    expect(planned.entry.name).toBe('photo.jpg');
  });

  it('sanitizes traversal and unsafe characters out of the path segment', () => {
    expect(sanitizeAssetFileName('../../evil?.png')).toBe('evil-.png');
    const planned = planAssetImport([], { name: '..\\..\\secret.txt', size: 1 });
    expect(planned.entry.path).toBe('assets/secret.txt');
    expect(planned.entry.name).toBe('secret.txt');
  });

  it('removes manifest entries by path', () => {
    const manifest: AssetEntry[] = [
      { path: 'assets/a.png', name: 'a.png' },
      { path: 'assets/b.png', name: 'b.png' },
    ];
    expect(removeAssetEntry(manifest, 'assets/a.png').map((e) => e.path)).toEqual(['assets/b.png']);
    expect(removeAssetEntry(manifest, 'assets/missing.png')).toHaveLength(2);
  });
});

describe('asset reference normalization', () => {
  it('accepts assets/, ./assets/ and /assets/ spellings only', () => {
    expect(normalizeAssetRef('assets/a.jpg')).toBe('assets/a.jpg');
    expect(normalizeAssetRef('./assets/a.jpg')).toBe('assets/a.jpg');
    expect(normalizeAssetRef('/assets/a.jpg')).toBe('assets/a.jpg');
    expect(normalizeAssetRef('https://cdn.example.com/a.jpg')).toBeNull();
    expect(normalizeAssetRef('data:image/png;base64,xx')).toBeNull();
    expect(normalizeAssetRef('#frag')).toBeNull();
    expect(normalizeAssetRef('assets/../secret')).toBeNull();
    expect(normalizeAssetRef('pages/about')).toBeNull();
  });

  it('relativizes by page depth', () => {
    expect(relativizeAssetRef('assets/a.jpg', 0)).toBe('assets/a.jpg');
    expect(relativizeAssetRef('./assets/a.jpg', 2)).toBe('../../assets/a.jpg');
    expect(relativizeAssetRef('https://x/y.jpg', 1)).toBe('https://x/y.jpg');
  });
});

describe('asset reference counts', () => {
  it('counts props, overrides, socialImage and favicon across pages', () => {
    const img = { ...createNode('image'), props: { ...createNode('image').props, src: 'assets/hero.jpg' } };
    const withOverride = {
      ...createNode('image'),
      props: { ...createNode('image').props, src: 'https://cdn.example.com/ext.jpg' },
      overrides: { mobile: { src: './assets/hero.jpg' } },
    };
    const page = createPage({ id: 'home', slug: '', name: 'Home' });
    page.root.children = [img, withOverride];
    page.socialImage = 'assets/hero.jpg';
    const project = createProject({
      id: 'p',
      name: 'Site',
      pages: [{ id: 'home', slug: '' }],
    });
    project.settings.favicon = 'assets/favicon.png';

    const counts = collectAssetReferenceCounts(project, { home: page });
    expect(counts.get('assets/hero.jpg')).toBe(3);
    expect(counts.get('assets/favicon.png')).toBe(1);
    expect(counts.has('https://cdn.example.com/ext.jpg')).toBe(false);
  });

  it('counts custom-css url() references (review minor 11)', () => {
    const styled = {
      ...createNode('section'),
      props: { ...createNode('section').props, 'custom-css': 'background-image: url(assets/bg.png)' },
    };
    const page = createPage({ id: 'home', slug: '', name: 'Home' });
    page.root.children = [styled];
    const project = createProject({ id: 'p', name: 'Site', pages: [{ id: 'home', slug: '' }] });
    const counts = collectAssetReferenceCounts(project, { home: page });
    expect(counts.get('assets/bg.png')).toBe(1);
  });
});
