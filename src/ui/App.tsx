import { useCallback, useEffect, useRef, useState } from 'react';
import { clearOverride, setOverride } from '../core/breakpoints';
import {
  createNode,
  findNode,
  findParent,
  insertNode,
  pasteSubtrees,
  rangeSelection,
  removeNode,
  updateNode,
} from '../core/document';
import { createPage, createProject } from '../core/project';
import { resolveNodeDef } from '../core/registry';
import { parseDocument, serializeDocument } from '../core/serialize';
import {
  addPage,
  applyToActivePage,
  createSession,
  getActivePage,
  getSnapshot,
  redoSession,
  replaceActivePage,
  selectNodes,
  setActiveBreakpoint,
  setActivePage,
  undoSession,
  type EditorSession,
} from '../core/session';
import type { BuilderDocument, PropertyValue, SceneNode } from '../core/types';
import { downloadFile, slugify } from '../lib/download';
import { loadEditorData, saveEditorData } from '../lib/storage';
import { exportDocumentToHtml } from '../render/html';
import { ElementPalette } from './ElementPalette';
import { HierarchyPanel, visibleHierarchyIds } from './HierarchyPanel';
import { Inspector } from './Inspector';
import type { SelectModifiers } from './NodeView';
import { PageList } from './PageList';
import { Toolbar } from './Toolbar';
import { Viewport } from './Viewport';

function freshSession(): EditorSession {
  const home = createPage({ name: 'Home', slug: '', title: 'Home' });
  const project = createProject({ name: 'Untitled site', pages: [{ id: home.id, slug: '' }] });
  return createSession(project, { [home.id]: home });
}

function loadInitial(): { session: EditorSession; recoveredFromCorrupt: boolean } {
  const result = loadEditorData();
  if (result.kind === 'stored' || result.kind === 'legacy') {
    return { session: createSession(result.data.project, result.data.pages), recoveredFromCorrupt: false };
  }
  // Corrupt autosave was preserved under a backup key; start fresh but do not
  // overwrite storage until the user makes an edit (see save effect below).
  return { session: freshSession(), recoveredFromCorrupt: result.kind === 'corrupt' };
}

function activePageAsDocument(session: EditorSession): BuilderDocument {
  const page = getActivePage(session);
  return {
    version: 1,
    name: page.title || page.name,
    root: page.root,
    updatedAt: new Date().toISOString(),
  };
}

export function App() {
  const [initial] = useState(loadInitial);
  const [session, setSession] = useState<EditorSession>(initial.session);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const recoveredFromCorrupt = useRef(initial.recoveredFromCorrupt);
  const lastEditRef = useRef<{ key: string; at: number } | null>(null);

  const snapshot = getSnapshot(session);
  const page = getActivePage(session);
  const doc = page.root;
  const selectedId = session.selection.length === 1 ? session.selection[0] : null;
  const selectedNode = selectedId ? findNode(doc, selectedId) : undefined;
  const [clipboard, setClipboard] = useState<SceneNode[]>([]);
  const clipboardRef = useRef<SceneNode[]>([]);
  clipboardRef.current = clipboard;
  const anchorRef = useRef<string | null>(null);
  const [hierarchyQuery, setHierarchyQuery] = useState('');

  useEffect(() => {
    if (recoveredFromCorrupt.current && session.history.past.length === 0) return;
    recoveredFromCorrupt.current = false;
    saveEditorData(snapshot);
  }, [snapshot, session.history.past.length]);

  const select = useCallback((id: string, modifiers: SelectModifiers = { toggle: false, range: false }) => {
    const current = sessionRef.current;
    const root = getActivePage(current).root;
    let ids: string[];
    if (modifiers.range) {
      // Range from the explicit anchor (not moved by further shift-clicks);
      // Ctrl+Shift unions the range with the existing selection.
      const flat = visibleHierarchyIds(root, hierarchyQuery);
      ids = rangeSelection(flat, current.selection, anchorRef.current, id, modifiers.toggle);
    } else if (modifiers.toggle) {
      anchorRef.current = id;
      ids = current.selection.includes(id)
        ? current.selection.filter((selected) => selected !== id)
        : [...current.selection, id];
    } else {
      anchorRef.current = id;
      ids = [id];
    }
    setSession(ids.length > 0 ? selectNodes(current, ids) : { ...current, selection: [] });
  }, [hierarchyQuery]);

  /**
   * Edit one node in the active page. `mutate` returning the same node is a
   * no-op. With a coalesce key, rapid repeated edits (typing) replace the
   * present snapshot instead of growing history per keystroke.
   */
  const editNode = useCallback(
    (nodeId: string, mutate: (node: SceneNode) => SceneNode, coalesceKey: string | null) => {
      const current = sessionRef.current;
      const currentPage = getActivePage(current);
      const node = findNode(currentPage.root, nodeId);
      if (!node) return;
      const nextNode = mutate(node);
      if (nextNode === node) return;

      const nextPage = { ...currentPage, root: updateNode(currentPage.root, nodeId, () => nextNode) };
      const now = Date.now();
      // A null coalesce key means editor-only state (e.g. hierarchy collapse):
      // replace the present snapshot so it never becomes an undo step.
      const coalesce =
        coalesceKey === null ||
        (lastEditRef.current?.key === coalesceKey && now - lastEditRef.current.at < 1000);
      lastEditRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
      setSession(coalesce ? replaceActivePage(current, nextPage) : applyToActivePage(current, () => nextPage));
    },
    [],
  );

  const addElement = useCallback(
    (type: string) => {
      const node = createNode(type);
      const current = sessionRef.current;
      const root = getActivePage(current).root;
      const selected = current.selection[0] ? findNode(root, current.selection[0]) : undefined;
      const parent =
        selected && resolveNodeDef(selected.type).allowChildren !== false
          ? selected
          : (selected ? findParent(root, selected.id) : undefined) ?? root;
      const nextPage = { ...getActivePage(current), root: insertNode(root, parent.id, node) };
      setSession(selectNodes(applyToActivePage(current, () => nextPage), [node.id]));
    },
    [],
  );

  const deleteSelected = useCallback(() => {
    const current = sessionRef.current;
    const currentPage = getActivePage(current);
    const ids = current.selection.filter((id) => id !== currentPage.root.id);
    if (ids.length === 0) return;
    let nextRoot = currentPage.root;
    for (const id of ids) nextRoot = removeNode(nextRoot, id);
    // Select the first surviving ancestor (the direct parent may itself be deleted).
    let targetId = nextRoot.id;
    outer: for (const id of ids) {
      let ancestor = findParent(currentPage.root, id);
      while (ancestor) {
        if (findNode(nextRoot, ancestor.id)) {
          targetId = ancestor.id;
          break outer;
        }
        ancestor = findParent(currentPage.root, ancestor.id);
      }
    }
    const applied = applyToActivePage(current, () => ({ ...currentPage, root: nextRoot }));
    setSession(selectNodes(applied, [targetId]));
    lastEditRef.current = null;
  }, []);

  const copySelection = useCallback((): boolean => {
    const current = sessionRef.current;
    const root = getActivePage(current).root;
    const nodes = current.selection
      .map((id) => findNode(root, id))
      .filter((node): node is SceneNode => node !== undefined && node.id !== root.id);
    setClipboard(nodes);
    return nodes.length > 0;
  }, []);

  const pasteSelection = useCallback(() => {
    const sources = clipboardRef.current;
    if (sources.length === 0) return;
    const current = sessionRef.current;
    const currentPage = getActivePage(current);
    const { root: nextRoot, pastedIds } = pasteSubtrees(currentPage.root, sources);
    const applied = applyToActivePage(current, () => ({ ...currentPage, root: nextRoot }));
    setSession(selectNodes(applied, pastedIds));
    lastEditRef.current = null;
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable);

      if (!isTyping && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        setSession(event.shiftKey ? redoSession : undoSession);
        return;
      }
      if (!isTyping && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
        if (copySelection()) event.preventDefault();
        return;
      }
      if (!isTyping && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
        event.preventDefault();
        pasteSelection();
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && !isTyping) {
        event.preventDefault();
        deleteSelected();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteSelected, copySelection, pasteSelection]);

  const handleNew = () => {
    if (!window.confirm('Start a new project? Unsaved changes are lost.')) return;
    recoveredFromCorrupt.current = false;
    lastEditRef.current = null;
    anchorRef.current = null;
    setClipboard([]);
    setSession(freshSession());
  };

  const handleSave = () => {
    const document = activePageAsDocument(sessionRef.current);
    downloadFile(`${slugify(document.name)}.json`, serializeDocument(document), 'application/json');
  };

  const handleLoad = async (file: File) => {
    try {
      const parsed = parseDocument(await file.text());
      const current = sessionRef.current;
      const currentPage = getActivePage(current);
      const nextPage = { ...currentPage, name: parsed.name, title: parsed.name, root: parsed.root };
      setClipboard([]);
      anchorRef.current = null;
      setSession(selectNodes(applyToActivePage(current, () => nextPage), [parsed.root.id]));
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not load that file.');
    }
  };

  const handleExport = () => {
    const document = activePageAsDocument(sessionRef.current);
    downloadFile(`${slugify(document.name)}.html`, exportDocumentToHtml(document), 'text/html');
  };

  const handleAddPage = () => {
    const name = window.prompt('Page name');
    if (!name?.trim()) return;
    const slug = slugify(name);
    const current = sessionRef.current;
    if (getSnapshot(current).project.pages.some((entry) => entry.slug === slug)) {
      window.alert(`A page with slug "/${slug}" already exists.`);
      return;
    }
    const newPage = createPage({ name: name.trim(), slug, title: name.trim() });
    try {
      setSession(addPage(current, newPage));
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not add that page.');
    }
  };

  return (
    <div className="app-shell">
      <Toolbar
        canUndo={session.history.past.length > 0}
        canRedo={session.history.future.length > 0}
        onUndo={() => setSession(undoSession)}
        onRedo={() => setSession(redoSession)}
        onNew={handleNew}
        onSave={handleSave}
        onLoad={handleLoad}
        onExport={handleExport}
      />

      <div className="app-body">
        <aside className="panel panel-left">
          <PageList
            project={snapshot.project}
            pages={snapshot.pages}
            activePageId={session.activePageId}
            onSwitch={(id) => setSession(setActivePage(sessionRef.current, id))}
            onAdd={handleAddPage}
          />
          <ElementPalette onAdd={addElement} />
          <HierarchyPanel
            root={doc}
            selectedIds={session.selection}
            onSelect={select}
            onCopy={copySelection}
            onPaste={pasteSelection}
            canPaste={clipboard.length > 0}
            query={hierarchyQuery}
            onQueryChange={setHierarchyQuery}
            onToggleCollapsed={(id) =>
              editNode(
                id,
                (n) => ({ ...n, editor: { ...n.editor, collapsed: !n.editor?.collapsed } }),
                null,
              )
            }
          />
        </aside>

        <main className="workspace">
          <Viewport
            project={snapshot.project}
            page={page}
            selectedIds={session.selection}
            activeBreakpointId={session.activeBreakpointId}
            onSelect={select}
            onActivateBreakpoint={(id) => setSession(setActiveBreakpoint(sessionRef.current, id))}
          />
        </main>

        <aside className="panel panel-right">
          {session.selection.length > 1 ? (
            <div className="inspector-empty-state">
              <div className="empty-glyph">◇</div>
              <h2>{session.selection.length} nodes selected</h2>
              <p>Property editing applies to a single node. Delete and copy/paste work on the whole selection.</p>
              <div className="multi-select-actions">
                <button type="button" className="button ghost" onClick={copySelection}>
                  Copy
                </button>
                <button type="button" className="button ghost" onClick={pasteSelection} disabled={clipboard.length === 0}>
                  Paste
                </button>
                <button type="button" className="button danger multi-select-delete" onClick={deleteSelected}>
                  Delete selection
                </button>
              </div>
            </div>
          ) : selectedNode ? (
            <Inspector
              node={selectedNode}
              canDelete={selectedNode.id !== doc.id}
              breakpoints={snapshot.project.breakpoints}
              activeBreakpointId={session.activeBreakpointId}
              onActivateBreakpoint={(id) => setSession(setActiveBreakpoint(sessionRef.current, id))}
              onChangeAtBreakpoint={(breakpointId, property, value) =>
                editNode(
                  selectedNode.id,
                  (n) => setOverride(n, breakpointId, property, value as PropertyValue),
                  `${selectedNode.id}:${breakpointId}:${property}`,
                )
              }
              onClearOverride={(breakpointId, property) =>
                editNode(
                  selectedNode.id,
                  (n) => clearOverride(n, breakpointId, property),
                  `${selectedNode.id}:${breakpointId}:${property}:clear:${Date.now()}`,
                )
              }
              onChange={(property, value) =>
                editNode(
                  selectedNode.id,
                  (n) =>
                    Object.is(n.props[property], value)
                      ? n
                      : { ...n, props: { ...n.props, [property]: value as PropertyValue } },
                  `${selectedNode.id}:${property}`,
                )
              }
              onRename={(name) =>
                editNode(
                  selectedNode.id,
                  (n) => (n.name === name ? n : { ...n, name }),
                  `${selectedNode.id}:__name`,
                )
              }
              onDelete={deleteSelected}
            />
          ) : (
            <div className="inspector-empty-state">
              <div className="empty-glyph">◇</div>
              <h2>Nothing selected</h2>
              <p>Pick a node in the hierarchy or click something in the preview.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
