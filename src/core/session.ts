import { findNode } from './document';
import { createHistory, pushHistory, redoHistory, undoHistory, type History } from './history';
import { assertValidSlug } from './project';
import type { PageFile, ProjectFile, SceneNode } from './types';

/**
 * Editor session (M2, INTERFACES): commands in, snapshots out.
 *
 * Undoable content lives in a `History<EditorSnapshot>` (project + pages).
 * Ephemeral UI state — active page/breakpoint and selection — lives outside
 * the history, so switching pages is not an undoable edit. All commands are
 * immutable and framework-free; the React shell only holds the session.
 */

export interface EditorSnapshot {
  project: ProjectFile;
  pages: Record<string, PageFile>;
}

export interface EditorSession {
  history: History<EditorSnapshot>;
  activePageId: string;
  activeBreakpointId: string | null;
  selection: string[];
}

export function createSession(
  project: ProjectFile,
  pages: Record<string, PageFile>,
  options: { activePageId?: string; activeBreakpointId?: string | null } = {},
): EditorSession {
  const firstEntry = project.pages[0];
  const activePageId = options.activePageId ?? firstEntry?.id;
  if (!activePageId || !pages[activePageId]) {
    throw new Error(`Cannot create a session: unknown page "${activePageId ?? ''}".`);
  }
  if (project.pages.length > 0 && !project.pages.some((entry) => entry.id === activePageId)) {
    throw new Error(`Cannot create a session: page "${activePageId}" is not in the project.`);
  }
  const defaultBreakpoint =
    options.activeBreakpointId === undefined
      ? (project.breakpoints.find((bp) => bp.enabled)?.id ?? null)
      : options.activeBreakpointId;
  if (defaultBreakpoint !== null && !project.breakpoints.some((bp) => bp.id === defaultBreakpoint)) {
    throw new Error(`unknown breakpoint: ${defaultBreakpoint}`);
  }
  return {
    history: createHistory({ project, pages }),
    activePageId,
    activeBreakpointId: defaultBreakpoint,
    selection: [],
  };
}

export function getSnapshot(session: EditorSession): EditorSnapshot {
  return session.history.present;
}

export function getActivePage(session: EditorSession): PageFile {
  const page = session.history.present.pages[session.activePageId];
  if (!page) throw new Error(`unknown page: ${session.activePageId}`);
  return page;
}

function pruneSelection(session: EditorSession, snapshot: EditorSnapshot): string[] {
  const page = snapshot.pages[session.activePageId] ?? Object.values(snapshot.pages)[0];
  if (!page) return [];
  const kept = session.selection.filter((id) => findNode(page.root, id));
  // Keep the array identity when nothing was pruned: the canvas is memoized
  // on selectedIds, and a fresh array per keystroke would re-render every node.
  return kept.length === session.selection.length ? session.selection : kept;
}

function withSnapshot(session: EditorSession, snapshot: EditorSnapshot): EditorSession {
  const history = pushHistory(session.history, snapshot);
  if (history === session.history) return session;
  const activePageId = snapshot.pages[session.activePageId]
    ? session.activePageId
    : (snapshot.project.pages[0]?.id ?? Object.keys(snapshot.pages)[0]);
  const next: EditorSession = { ...session, history, activePageId };
  return { ...next, selection: pruneSelection(next, snapshot) };
}

/** Replace the active page via a pure page transform; no-op edits skip history. */
export function applyToActivePage(
  session: EditorSession,
  update: (page: PageFile) => PageFile,
): EditorSession {
  const page = getActivePage(session);
  const nextPage = update(page);
  if (nextPage === page) return session;
  const { project, pages } = session.history.present;
  return withSnapshot(session, { project, pages: { ...pages, [page.id]: nextPage } });
}

/** Replace the active page's scene root via a pure root transform. */
export function applyToActiveRoot(
  session: EditorSession,
  update: (root: SceneNode) => SceneNode,
): EditorSession {
  return applyToActivePage(session, (page) => {
    const root = update(page.root);
    return root === page.root ? page : { ...page, root };
  });
}

/**
 * Replace the active page in the present snapshot WITHOUT a history entry —
 * for editor-only state (hierarchy collapse) and coalesced typing edits,
 * where undo should revert to the last discrete edit, skipping intermediates.
 */
export function replaceActivePage(session: EditorSession, page: PageFile): EditorSession {
  if (page.id !== session.activePageId) throw new Error(`unknown page: ${page.id}`);
  const { project, pages } = session.history.present;
  const next: EditorSession = {
    ...session,
    history: { ...session.history, present: { project, pages: { ...pages, [page.id]: page } } },
  };
  return { ...next, selection: pruneSelection(next, next.history.present) };
}

export function setActivePage(session: EditorSession, pageId: string): EditorSession {
  if (!session.history.present.pages[pageId]) throw new Error(`unknown page: ${pageId}`);
  if (pageId === session.activePageId) return session;
  return { ...session, activePageId: pageId, selection: [] };
}

export function setActiveBreakpoint(
  session: EditorSession,
  breakpointId: string | null,
): EditorSession {
  if (breakpointId === session.activeBreakpointId) return session;
  if (
    breakpointId !== null &&
    !session.history.present.project.breakpoints.some((bp) => bp.id === breakpointId)
  ) {
    throw new Error(`unknown breakpoint: ${breakpointId}`);
  }
  return { ...session, activeBreakpointId: breakpointId };
}

export function selectNodes(session: EditorSession, nodeIds: string[]): EditorSession {
  const page = getActivePage(session);
  for (const id of nodeIds) {
    if (!findNode(page.root, id)) throw new Error(`unknown node: ${id}`);
  }
  return { ...session, selection: [...nodeIds] };
}

/**
 * Replace the project via a pure project transform (M3: tokens/components
 * live at project level). No-op edits (same object returned) skip history.
 */
export function applyToProject(
  session: EditorSession,
  update: (project: ProjectFile) => ProjectFile,
): EditorSession {
  const { project, pages } = session.history.present;
  const nextProject = update(project);
  if (nextProject === project) return session;
  return withSnapshot(session, { project: nextProject, pages });
}

/**
 * Replace the project in the present snapshot WITHOUT a history entry —
 * for coalesced typing edits (token/component fields), mirroring
 * `replaceActivePage`.
 */
export function replaceProject(session: EditorSession, project: ProjectFile): EditorSession {
  if (project.id !== session.history.present.project.id) {
    throw new Error(`unknown project: ${project.id}`);
  }
  const { pages } = session.history.present;
  const next: EditorSession = {
    ...session,
    history: { ...session.history, present: { project, pages } },
  };
  return { ...next, selection: pruneSelection(next, next.history.present) };
}

/**
 * Replace the whole snapshot (project + pages) in one history entry — for
 * cross-cutting edits that touch both, e.g. capturing a component from a
 * page selection (new definition + instance swap) or un-exposing a prop
 * (definition change + stripping overrides from every instance).
 */
export function applyToSnapshot(
  session: EditorSession,
  update: (snapshot: EditorSnapshot) => EditorSnapshot,
): EditorSession {
  return withSnapshot(session, update(session.history.present));
}

/** Add a page (project entry + page file) and activate it. */
export function addPage(session: EditorSession, page: PageFile): EditorSession {
  assertValidSlug(page.slug);
  const { project, pages } = session.history.present;
  if (pages[page.id] || project.pages.some((entry) => entry.id === page.id)) {
    throw new Error(`Page "${page.id}" already exists.`);
  }
  if (project.pages.some((entry) => entry.slug === page.slug)) {
    throw new Error(`duplicate page slug: ${page.slug}`);
  }
  const nextProject: ProjectFile = {
    ...project,
    pages: [...project.pages, { id: page.id, slug: page.slug }],
  };
  const next: EditorSession = {
    ...session,
    activePageId: page.id,
    selection: [],
  };
  return {
    ...next,
    history: pushHistory(session.history, {
      project: nextProject,
      pages: { ...pages, [page.id]: page },
    }),
  };
}

/** Delete a page (project entry + page file). The last page cannot be removed. */
export function removePage(session: EditorSession, pageId: string): EditorSession {
  const { project, pages } = session.history.present;
  if (!pages[pageId] || !project.pages.some((entry) => entry.id === pageId)) {
    throw new Error(`unknown page: ${pageId}`);
  }
  if (project.pages.length <= 1) {
    throw new Error('A project needs at least one page.');
  }
  const nextPages = { ...pages };
  delete nextPages[pageId];
  const nextProject: ProjectFile = {
    ...project,
    pages: project.pages.filter((entry) => entry.id !== pageId),
  };
  return withSnapshot(
    { ...session, selection: session.activePageId === pageId ? [] : session.selection },
    { project: nextProject, pages: nextPages },
  );
}

export function undoSession(session: EditorSession): EditorSession {
  const history = undoHistory(session.history);
  if (history === session.history) return session;
  const next: EditorSession = {
    ...session,
    history,
    activePageId: history.present.pages[session.activePageId]
      ? session.activePageId
      : (history.present.project.pages[0]?.id ?? Object.keys(history.present.pages)[0]),
  };
  return { ...next, selection: pruneSelection(next, history.present) };
}

export function redoSession(session: EditorSession): EditorSession {
  const history = redoHistory(session.history);
  if (history === session.history) return session;
  const next: EditorSession = { ...session, history };
  return { ...next, selection: pruneSelection(next, history.present) };
}
