import { useCallback, useEffect, useState } from 'react';
import {
  addChildNode,
  createDocument,
  createNode,
  deleteNode,
  findNode,
  findParent,
  renameNode,
  toggleCollapsed,
  updateProperty,
} from '../core/document';
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from '../core/history';
import { resolveNodeDef } from '../core/registry';
import { parseDocument, serializeDocument } from '../core/serialize';
import type { BuilderDocument, PropertyValue } from '../core/types';
import { downloadFile, slugify } from '../lib/download';
import { loadDocument, saveDocument } from '../lib/storage';
import { exportDocumentToHtml } from '../render/html';
import { ElementPalette } from './ElementPalette';
import { HierarchyPanel } from './HierarchyPanel';
import { Inspector } from './Inspector';
import { Toolbar } from './Toolbar';
import { Viewport } from './Viewport';

export function App() {
  const [history, setHistory] = useState(() =>
    createHistory(loadDocument() ?? createDocument()),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const doc = history.present;

  const selectedNode = selectedId ? findNode(doc.root, selectedId) : undefined;

  useEffect(() => {
    saveDocument(doc);
  }, [doc]);

  const commit = useCallback((update: (document: BuilderDocument) => BuilderDocument) => {
    setHistory((current) => pushHistory(current, update(current.present)));
  }, []);

  const addElement = useCallback(
    (type: string) => {
      const selected = selectedId ? findNode(doc.root, selectedId) : undefined;
      const canHoldChildren = selected
        ? resolveNodeDef(selected.type).allowChildren !== false
        : false;
      const parent = canHoldChildren
        ? selected!
        : (selected ? findParent(doc.root, selected.id) : undefined) ?? doc.root;

      const node = createNode(type);
      commit((current) => addChildNode(current, parent.id, node));
      setSelectedId(node.id);
    },
    [commit, doc.root, selectedId],
  );

  const deleteSelected = useCallback(() => {
    if (!selectedNode || selectedNode.id === doc.root.id) return;
    const parent = findParent(doc.root, selectedNode.id);
    commit((current) => deleteNode(current, selectedNode.id));
    setSelectedId(parent?.id ?? null);
  }, [commit, doc.root, selectedNode]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        setHistory(event.shiftKey ? redoHistory : undoHistory);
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
    if (!window.confirm('Start a new document? Unsaved changes are lost.')) return;
    const next = createDocument();
    setHistory(createHistory(next));
    setSelectedId(next.root.id);
  };

  const handleSave = () => {
    downloadFile(`${slugify(doc.name)}.json`, serializeDocument(doc), 'application/json');
  };

  const handleLoad = async (file: File) => {
    try {
      const parsed = parseDocument(await file.text());
      setHistory(createHistory(parsed));
      setSelectedId(parsed.root.id);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not load that file.');
    }
  };

  const handleExport = () => {
    downloadFile(`${slugify(doc.name)}.html`, exportDocumentToHtml(doc), 'text/html');
  };

  return (
    <div className="app-shell">
      <Toolbar
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onUndo={() => setHistory(undoHistory)}
        onRedo={() => setHistory(redoHistory)}
        onNew={handleNew}
        onSave={handleSave}
        onLoad={handleLoad}
        onExport={handleExport}
      />

      <div className="app-body">
        <aside className="panel panel-left">
          <ElementPalette onAdd={addElement} />
          <HierarchyPanel
            root={doc.root}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onToggleCollapsed={(id) => commit((current) => toggleCollapsed(current, id))}
          />
        </aside>

        <main className="workspace">
          <Viewport doc={doc} selectedId={selectedId} onSelect={setSelectedId} />
        </main>

        <aside className="panel panel-right">
          {selectedNode ? (
            <Inspector
              node={selectedNode}
              canDelete={selectedNode.id !== doc.root.id}
              onChange={(property, value) =>
                commit((current) =>
                  updateProperty(current, selectedNode.id, property, value as PropertyValue),
                )
              }
              onRename={(name) =>
                commit((current) => renameNode(current, selectedNode.id, name))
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
