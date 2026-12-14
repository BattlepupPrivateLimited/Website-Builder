import { describe, expect, it } from 'vitest';
import { createPage, createProject } from './project';
import { migrateLegacyDocument } from './project';
import {
  addPage,
  applyToActivePage,
  applyToActiveRoot,
  applyToProject,
  applyToSnapshot,
  createSession,
  getActivePage,
  getSnapshot,
  redoSession,
  removePage,
  replaceActivePage,
  replaceProject,
  selectNodes,
  setActiveBreakpoint,
  setActivePage,
  undoSession,
} from './session';
import type { BuilderDocument, PageFile, ProjectFile } from './types';

function fixture(): { project: ProjectFile; pages: Record<string, PageFile> } {
  const home = createPage({ name: 'Home', slug: '', id: 'home' });
  const about = createPage({ name: 'About', slug: 'about', id: 'about' });
  const project = createProject({ name: 'Site', id: 'proj' });
  project.pages = [
    { id: 'home', slug: '' },
    { id: 'about', slug: 'about' },
  ];
  return { project, pages: { home, about } };
}

describe('editor session', () => {
  it('creates a session on the first page and first enabled breakpoint', () => {
    const { project, pages } = fixture();
    const session = createSession(project, pages);
    expect(session.activePageId).toBe('home');
    expect(session.activeBreakpointId).toBe('mobile');
    expect(getActivePage(session).id).toBe('home');
    expect(session.selection).toEqual([]);
    expect(session.history.present.project).toBe(project);
  });

  it('applies page edits as undoable snapshots without mutating the input session', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    const s1 = applyToActivePage(s0, (page) => ({ ...page, title: 'New title' }));
    expect(getActivePage(s1).title).toBe('New title');
    expect(getActivePage(s0).title).toBe('Home');
    expect(s1.history.past).toHaveLength(1);

    const undone = undoSession(s1);
    expect(getActivePage(undone).title).toBe('Home');
    expect(getActivePage(redoSession(undone)).title).toBe('New title');
  });

  it('no-op page edits do not grow history', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    const s1 = applyToActivePage(s0, (page) => page);
    expect(s1.history.past).toHaveLength(0);
  });

  it('edits the active page root immutably', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    const s1 = applyToActiveRoot(s0, (root) => ({ ...root, name: 'Renamed root' }));
    expect(getActivePage(s1).root.name).toBe('Renamed root');
    expect(getActivePage(s0).root.name).toBe('Body');
  });

  it('switches pages and breakpoints, clearing selection, and validates ids', () => {
    const { project, pages } = fixture();
    let session = createSession(project, pages);
    const rootId = getActivePage(session).root.id;
    session = selectNodes(session, [rootId]);
    expect(session.selection).toEqual([rootId]);

    session = setActivePage(session, 'about');
    expect(getActivePage(session).id).toBe('about');
    expect(session.selection).toEqual([]);
    expect(() => setActivePage(session, 'missing')).toThrow(/unknown page/);

    session = setActiveBreakpoint(session, 'desktop');
    expect(session.activeBreakpointId).toBe('desktop');
    expect(setActiveBreakpoint(session, null).activeBreakpointId).toBeNull();
    expect(() => setActiveBreakpoint(session, 'missing')).toThrow(/unknown breakpoint/);
  });

  it('validates selection against the active page and prunes it on undo', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    expect(() => selectNodes(s0, ['missing'])).toThrow(/unknown node/);

    const rootId = getActivePage(s0).root.id;
    const base = selectNodes(s0, [rootId]);
    const edited = applyToActiveRoot(base, (root) => ({ ...root, id: 'replaced-root' }));
    expect(edited.selection).toEqual([]);
    const undone = undoSession(selectNodes(edited, ['replaced-root']));
    expect(undone.selection).toEqual([]);
  });

  it('undoes across pages: edits on each page revert in reverse order', () => {
    const { project, pages } = fixture();
    let session = createSession(project, pages);
    session = applyToActivePage(session, (p) => ({ ...p, title: 'Home v2' }));
    session = setActivePage(session, 'about');
    session = applyToActivePage(session, (p) => ({ ...p, title: 'About v2' }));
    expect(session.history.present.pages.about.title).toBe('About v2');

    session = undoSession(session);
    expect(session.activePageId).toBe('about');
    expect(session.history.present.pages.about.title).toBe('About');
    expect(session.history.present.pages.home.title).toBe('Home v2');

    session = undoSession(session);
    expect(session.history.present.pages.home.title).toBe('Home');
  });

  it('undoes addPage back to the previous page set', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    const s1 = addPage(s0, createPage({ name: 'Contact', slug: 'contact', id: 'contact' }));
    const undone = undoSession(s1);
    expect(Object.keys(undone.history.present.pages)).not.toContain('contact');
    expect(undone.history.present.project.pages).toHaveLength(2);
    expect(getActivePage(undone).id).toBe('home');
  });

  it('replaceActivePage changes content without a history entry', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    const s1 = applyToActivePage(s0, (p) => ({ ...p, title: 'Committed' }));
    const page = getActivePage(s1);
    const s2 = replaceActivePage(s1, { ...page, title: 'Typed…' });
    expect(getActivePage(s2).title).toBe('Typed…');
    expect(s2.history.past).toHaveLength(s1.history.past.length);
    expect(getActivePage(undoSession(s2)).title).toBe('Home');
  });

  it('applies project-level edits (tokens/components) as undoable snapshots', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    const s1 = applyToProject(s0, (p) => ({ ...p, tokens: [] }));
    expect(getSnapshot(s1).project.tokens).toEqual([]);
    expect(s1.history.past).toHaveLength(1);
    // No-op project edits skip history.
    expect(applyToProject(s1, (p) => p)).toBe(s1);
    expect(getSnapshot(undoSession(s1)).project).toBe(project);
  });

  it('replaceProject changes the project without a history entry and validates id', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    const s1 = applyToProject(s0, (p) => ({ ...p, name: 'Committed' }));
    const s2 = replaceProject(s1, { ...getSnapshot(s1).project, name: 'Typed…' });
    expect(getSnapshot(s2).project.name).toBe('Typed…');
    expect(s2.history.past).toHaveLength(s1.history.past.length);
    expect(getSnapshot(undoSession(s2)).project.name).toBe('Site');
    expect(() => replaceProject(s2, { ...project, id: 'other' })).toThrow(/unknown project/);
  });

  it('applyToSnapshot commits project + page changes as one undo step', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    const s1 = applyToSnapshot(s0, (snap) => ({
      project: { ...snap.project, name: 'Both' },
      pages: { ...snap.pages, home: { ...snap.pages.home, title: 'Home both' } },
    }));
    expect(s1.history.past).toHaveLength(1);
    expect(getSnapshot(s1).project.name).toBe('Both');
    expect(getActivePage(s1).title).toBe('Home both');
    const undone = undoSession(s1);
    expect(getSnapshot(undone).project.name).toBe('Site');
    expect(getActivePage(undone).title).toBe('Home');
  });

  it('adds pages to the project entries and page map, activating the new page', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    const contact = createPage({ name: 'Contact', slug: 'contact', id: 'contact' });
    const s1 = addPage(s0, contact);
    expect(getActivePage(s1).id).toBe('contact');
    expect(s1.history.present.project.pages.map((p) => p.slug)).toEqual(['', 'about', 'contact']);
    expect(s1.history.present.pages.contact.title).toBe('Contact');
    expect(s0.history.present.project.pages).toHaveLength(2);
    expect(() => addPage(s1, contact)).toThrow(/already exists/);
  });

  it('removes a page and switches away when it was active, undoably', () => {
    const { project, pages } = fixture();
    const s0 = createSession(project, pages);
    const s1 = removePage(s0, 'home');
    expect(s1.activePageId).toBe('about');
    expect(s1.history.present.pages.home).toBeUndefined();
    expect(s1.history.present.project.pages.map((entry) => entry.id)).toEqual(['about']);

    const undone = undoSession(s1);
    expect(undone.activePageId).toBe('about');
    expect(undone.history.present.pages.home).toBeDefined();
    expect(undone.history.present.project.pages).toHaveLength(2);

    expect(() => removePage(s1, 'about')).toThrow(/at least one page/);
    expect(() => removePage(s1, 'missing')).toThrow(/unknown page/);
  });
});

describe('legacy document migration', () => {
  it('wraps a legacy document as a one-page project', () => {
    const doc: BuilderDocument = {
      version: 1,
      name: 'Old site',
      updatedAt: '2026-01-01T00:00:00.000Z',
      root: { id: 'root', type: 'page', name: 'Page', props: {}, children: [] },
    };
    const { project, pages } = migrateLegacyDocument(doc);
    expect(project.name).toBe('Old site');
    expect(project.pages).toEqual([{ id: pages[Object.keys(pages)[0]].id, slug: '' }]);
    const page = Object.values(pages)[0];
    expect(page).toMatchObject({ name: 'Old site', slug: '', title: 'Old site' });
    expect(page.root).toBe(doc.root);
  });
});
