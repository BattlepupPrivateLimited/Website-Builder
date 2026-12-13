import { describe, expect, it } from 'vitest';
import { createPage, createProject } from '../core/project';
import { createDraftStore, MemoryDraftBackend, type DraftData } from './draft';
import { registerBuiltinNodes } from '../elements';

registerBuiltinNodes();

function sampleDraft(): DraftData {
  const home = createPage({ id: 'home', name: 'Home', slug: '' });
  const project = createProject({ id: 'p', name: 'Site', pages: [{ id: 'home', slug: '' }] });
  return {
    project,
    pages: { home },
    assets: { 'assets/a.jpg': new Uint8Array([9, 8, 7]) },
    savedKey: 'saved-123',
    folderName: 'mysite',
  };
}

describe('draft store (memory backend)', () => {
  it('round-trips project, pages, asset bytes, savedKey and folder name', async () => {
    const store = createDraftStore(new MemoryDraftBackend(), false);
    expect(await store.load()).toBeNull();
    await store.save(sampleDraft());
    const loaded = await store.load();
    expect(loaded?.project.name).toBe('Site');
    expect(loaded?.pages.home.slug).toBe('');
    expect(loaded?.assets['assets/a.jpg']).toEqual(new Uint8Array([9, 8, 7]));
    expect(loaded?.savedKey).toBe('saved-123');
    expect(loaded?.folderName).toBe('mysite');
  });

  it('returns null for a corrupt draft instead of throwing, and flags it', async () => {
    const backend = new MemoryDraftBackend();
    await backend.set('draft', 'current', { project: { nope: true }, pages: {} });
    const store = createDraftStore(backend, false);
    expect(await store.load()).toBeNull();
    expect(await store.hasCorruptDraft()).toBe(true);
  });

  it('stores and clears the folder handle with its project id', async () => {
    const store = createDraftStore(new MemoryDraftBackend(), false);
    const fakeHandle = { kind: 'directory', name: 'mysite' };
    await store.saveFolderHandle(fakeHandle, 'project-42');
    expect(await store.loadFolderHandle()).toEqual({ handle: fakeHandle, projectId: 'project-42' });
    await store.clearFolderHandle();
    expect(await store.loadFolderHandle()).toBeNull();
  });
});
