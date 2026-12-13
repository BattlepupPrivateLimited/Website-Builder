import { useCallback, useEffect, useState } from 'react';
import { createNode, findNode, findParent, insertNode, removeNode, updateNode } from '../core/document';
import { createPage, createProject } from '../core/project';
import { resolveNodeDef } from '../core/registry';
import { parseDocument, serializeDocument } from '../core/serialize';
import {
  addPage,
  applyToActivePage,
  applyToActiveRoot,
  createSession,
  getActivePage,
  getSnapshot,
  redoSession,
  selectNodes,
  setActiveBreakpoint,
  setActivePage,
  undoSession,
  type EditorSession,
} from '../core/session';
import type { BuilderDocument, PropertyValue } from '../core/types';
import { downloadFile, slugify } from '../lib/download';
import { loadEditorData, saveEditorData } from '../lib/storage';
import { exportDocumentToHtml } from '../render/html';
import { ElementPalette } from './ElementPalette';
import { HierarchyPanel } from './HierarchyPanel';
import { Inspector } from './Inspector';
import { PageList } from './PageList';
import { Toolbar } from './Toolbar';
import { Viewport } from './Viewport';

function freshSession(): EditorSession {
  const home = createPage({ name: 'Home', slug: '', title: 'Home' });
  const project = createProject({ name: 'Untitled site' });
  project.pages = [{ id: home.id, slug: '' }];
  return createSession(project, { [home.id]: home });
}

function initialSession(): EditorSession {
  const stored = loadEditorData();
  return stored ? createSession(stored.project, stored.pages) : freshSession();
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
  const [session, setSession] = useState<EditorSession>(initialSession);
  const snapshot = getSnapshot(session);
  const page = getActivePage(session);
  const doc = page.root;
  const selectedId = session.selection[0] ?? null;
  const selectedNode = selectedId ? findNode(doc, selectedId) : undefined;

  useEffect(() => {
    saveEditorData(snapshot);
  }, [snapshot]);

  const select = useCallback((id: string | null) => {
    setSession((current) => (id === null ? { ...current, selection: [] } : selectNodes(current, [id])));
  }, []);

  const addElement = useCallback(
    (type: string) => {
      const node = createNode(type);
      setSession((current) => {
        const root = getActivePage(current).root;
        const selected = selectedId ? findNode(root, selectedId) : undefined;
        const canHoldChildren = selected ? resolveNodeDef(selected.type).allowChildren !== false : false;
        const parent = canHoldChildren
          ? selected!
          : (selected ? findParent(root, selected.id) : undefined) ?? root;
        return selectNodes(applyToActiveRoot(current, (r) => insertNode(r, parent.id, node)), [node.id]);
      });
    },
    [selectedId],
  );

  const deleteSelected = useCallback(() => {
    if (!selectedNode || selectedNode.id === doc.id) return;
    const parent = findParent(doc, selectedNode.id);
    setSession((current) =>
      selectNodes(
        applyToActiveRoot(current, (r) => removeNode(r, selectedNode.id)),
        parent ? [parent.id] : [],
      ),
    );
  }, [doc, selectedNode]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        setSession(event.shiftKey ? redoSession : undoSession);
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && !isTyping) {
        event.preventDefault();
        deleteSelected();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteSelected]);

  const handleNew = () => {
    if (!window.confirm('Start a new project? Unsaved changes are lost.')) return;
    setSession(() => freshSession());
  };

  const handleSave = () => {
    const document = activePageAsDocument(session);
    downloadFile(`${slugify(document.name)}.json`, serializeDocument(document), 'application/json');
  };

  const handleLoad = async (file: File) => {
    try {
      const parsed = parseDocument(await file.text());
      setSession((current) =>
        selectNodes(
          applyToActivePage(current, (p) => ({ ...p, name: parsed.name, title: parsed.name, root: parsed.root })),
          [parsed.root.id],
        ),
      );
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not load that file.');
    }
  };

  const handleExport = () => {
    const document = activePageAsDocument(session);
    downloadFile(`${slugify(document.name)}.html`, exportDocumentToHtml(document), 'text/html');
  };

  const handleAddPage = () => {
    const name = window.prompt('Page name');
    if (!name?.trim()) return;
    const slug = snapshot.project.pages.length === 0 ? '' : slugify(name);
    const newPage = createPage({ name: name.trim(), slug, title: name.trim() });
    try {
      setSession((current) => addPage(current, newPage));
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
            onSwitch={(id) => setSession((current) => setActivePage(current, id))}
            onAdd={handleAddPage}
          />
          <ElementPalette onAdd={addElement} />
          <HierarchyPanel
            root={doc}
            selectedId={selectedId}
            onSelect={select}
            onToggleCollapsed={(id) =>
              setSession((current) =>
                applyToActiveRoot(current, (root) =>
                  updateNode(root, id, (n) => ({ ...n, editor: { ...n.editor, collapsed: !n.editor?.collapsed } })),
                ),
              )
            }
          />
        </aside>

        <main className="workspace">
          <Viewport
            project={snapshot.project}
            page={page}
            selectedId={selectedId}
            activeBreakpointId={session.activeBreakpointId}
            onSelect={select}
            onActivateBreakpoint={(id) => setSession((current) => setActiveBreakpoint(current, id))}
          />
        </main>

        <aside className="panel panel-right">
          {selectedNode ? (
            <Inspector
              node={selectedNode}
              canDelete={selectedNode.id !== doc.id}
              onChange={(property, value) =>
                setSession((current) =>
                  applyToActiveRoot(current, (root) =>
                    updateNode(root, selectedNode.id, (n) => ({
                      ...n,
                      props: { ...n.props, [property]: value as PropertyValue },
                    })),
                  ),
                )
              }
              onRename={(name) =>
                setSession((current) =>
                  applyToActiveRoot(current, (root) =>
                    updateNode(root, selectedNode.id, (n) => ({ ...n, name })),
                  ),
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
