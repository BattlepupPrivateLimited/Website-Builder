import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPage, createProject } from '../core/project';
import { loadEditorData, saveEditorData, saveDocument } from './storage';

const PROJECT_KEY = 'website-builder:project-v2';
const BACKUP_KEY = 'website-builder:project-v2-corrupt';
const LEGACY_KEY = 'website-builder:document';

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
}

describe('editor autosave loading', () => {
  let storage: ReturnType<typeof fakeStorage>;

  beforeEach(() => {
    storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('reports empty storage as empty', () => {
    expect(loadEditorData()).toEqual({ kind: 'empty' });
  });

  it('round-trips a saved project', () => {
    const home = createPage({ name: 'Home', slug: '', id: 'home' });
    const project = createProject({ name: 'Site', id: 'p', pages: [{ id: 'home', slug: '' }] });
    saveEditorData({ project, pages: { home } });
    const result = loadEditorData();
    expect(result.kind).toBe('stored');
    if (result.kind === 'stored') {
      expect(result.data.pages.home.root.id).toBe(home.root.id);
    }
  });

  it('migrates a legacy document when no v2 data exists', () => {
    saveDocument({
      version: 1,
      name: 'Old',
      updatedAt: '2026-01-01T00:00:00.000Z',
      root: { id: 'root', type: 'page', name: 'Page', props: {}, children: [] },
    });
    const result = loadEditorData();
    expect(result.kind).toBe('legacy');
    if (result.kind === 'legacy') {
      expect(Object.values(result.data.pages)[0].root.id).toBe('root');
    }
    expect(storage.map.has(PROJECT_KEY)).toBe(false);
  });

  it('reports corrupt v2 data, preserves it under the backup key, and does not fall back', () => {
    storage.setItem(LEGACY_KEY, JSON.stringify({
      version: 1, name: 'Old', updatedAt: '2026-01-01T00:00:00.000Z',
      root: { id: 'root', type: 'page', name: 'Page', props: {}, children: [] },
    }));
    storage.setItem(PROJECT_KEY, '{broken json');
    expect(loadEditorData()).toEqual({ kind: 'corrupt' });
    expect(storage.map.get(BACKUP_KEY)).toBe('{broken json');
  });

  it('rejects v2 data whose pages disagree with the project entries', () => {
    const home = createPage({ name: 'Home', slug: '', id: 'home' });
    const project = createProject({ name: 'Site', id: 'p', pages: [{ id: 'home', slug: '' }] });
    storage.setItem(PROJECT_KEY, JSON.stringify({ project, pages: { home: { ...home, slug: 'other' } } }));
    expect(loadEditorData().kind).toBe('corrupt');
  });

  it('rejects a pageless project instead of crashing session creation', () => {
    const project = createProject({ name: 'Site', id: 'p' });
    storage.setItem(PROJECT_KEY, JSON.stringify({ project, pages: {} }));
    expect(loadEditorData().kind).toBe('corrupt');
  });
});
