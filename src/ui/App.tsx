import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearOverride, setOverride } from '../core/breakpoints';
import {
  createComponentDef,
  createComponentDefFromNode,
  createInstance,
  detachInstance,
  findComponentDef,
  findInstances,
  removeInstanceOverrides,
  setInstanceOverride,
  setInstanceSlot,
  syncSlotsFromRoot,
  upsertComponentDef,
} from '../core/components';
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
  applyToProject,
  applyToSnapshot,
  createSession,
  getActivePage,
  getSnapshot,
  redoSession,
  replaceActivePage,
  replaceProject,
  selectNodes,
  setActiveBreakpoint,
  setActivePage,
  undoSession,
  type EditorSession,
} from '../core/session';
import { countTokenRefs, removeToken, upsertToken } from '../core/tokens';
import type { BuilderDocument, ComponentDef, PageFile, PropertyValue, SceneNode, Token } from '../core/types';
import { downloadFile, slugify } from '../lib/download';
import { loadEditorData, saveEditorData } from '../lib/storage';
import { exportDocumentToHtml } from '../render/html';
import { ComponentInspector } from './ComponentInspector';
import { ComponentsPanel } from './ComponentsPanel';
import { ElementPalette } from './ElementPalette';
import { HierarchyPanel, visibleHierarchyIds } from './HierarchyPanel';
import { Inspector } from './Inspector';
import type { SelectModifiers } from './NodeView';
import { PageList } from './PageList';
import { TokenPanel } from './TokenPanel';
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

  // Component subscene editing (SPEC-0002 Q16/Q19): one definition open at a
  // time; canvas/hierarchy/palette/inspector then target its root instead
  // of the active page. Ephemeral like active-page state (outside history);
  // the edits themselves commit into the same undo history.
  const [editingComponentId, setEditingComponentId] = useState<string | null>(null);
  const [componentSelection, setComponentSelection] = useState<string[]>([]);
  const editingRef = useRef(editingComponentId);
  editingRef.current = editingComponentId;
  const componentSelectionRef = useRef(componentSelection);
  componentSelectionRef.current = componentSelection;

  const snapshot = getSnapshot(session);
  const project = snapshot.project;
  const page = getActivePage(session);
  const editingDef: ComponentDef | undefined = editingComponentId
    ? findComponentDef(project, editingComponentId)
    : undefined;
  const inSubscene = editingDef !== undefined;
  const effectiveRoot = editingDef ? editingDef.root : page.root;
  const effectiveSelection = inSubscene ? componentSelection : session.selection;
  const selectedId = effectiveSelection.length === 1 ? effectiveSelection[0] : null;
  const selectedNode = selectedId ? findNode(effectiveRoot, selectedId) : undefined;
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

  // Closing a subscene whose definition was deleted (or undone away) must
  // not leave the editor pointing at nothing.
  useEffect(() => {
    if (editingComponentId && !editingDef) {
      setEditingComponentId(null);
      setComponentSelection([]);
    }
  }, [editingComponentId, editingDef]);

  const instanceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const roots = [
      ...Object.values(snapshot.pages).map((p) => p.root),
      ...project.components.map((def) => def.root),
    ];
    for (const def of project.components) {
      let total = 0;
      for (const root of roots) total += findInstances(root, def.id).length;
      counts.set(def.id, total);
    }
    return counts;
  }, [snapshot, project]);

  const tokenUsageFor = useCallback(
    (tokenId: string) =>
      countTokenRefs(
        [
          ...Object.values(sessionRef.current.history.present.pages).map((p) => p.root),
          ...sessionRef.current.history.present.project.components.map((def) => def.root),
        ],
        tokenId,
      ),
    [],
  );

  /** Coalescing rule shared by page/project/subscene commits (typing bursts collapse). */
  const shouldCoalesce = useCallback((coalesceKey: string | null) => {
    const now = Date.now();
    const coalesce =
      coalesceKey === null ||
      (lastEditRef.current?.key === coalesceKey && now - lastEditRef.current.at < 1000);
    lastEditRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
    return coalesce;
  }, []);

  const select = useCallback(
    (id: string, modifiers: SelectModifiers = { toggle: false, range: false }) => {
      const current = sessionRef.current;
      const editingId = editingRef.current;
      const def = editingId ? findComponentDef(current.history.present.project, editingId) : undefined;
      if (def) {
        let ids: string[];
        if (modifiers.range) {
          const flat = visibleHierarchyIds(def.root, hierarchyQuery);
          ids = rangeSelection(flat, componentSelectionRef.current, anchorRef.current, id, modifiers.toggle);
        } else if (modifiers.toggle) {
          anchorRef.current = id;
          ids = componentSelectionRef.current.includes(id)
            ? componentSelectionRef.current.filter((selected) => selected !== id)
            : [...componentSelectionRef.current, id];
        } else {
          anchorRef.current = id;
          ids = [id];
        }
        setComponentSelection(ids.filter((candidate) => findNode(def.root, candidate)));
        return;
      }
      const root = getActivePage(current).root;
      let ids: string[];
      if (modifiers.range) {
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
    },
    [hierarchyQuery],
  );

  const selectEffective = useCallback((ids: string[]) => {
    const current = sessionRef.current;
    const def = editingRef.current
      ? findComponentDef(current.history.present.project, editingRef.current)
      : undefined;
    if (def) {
      setComponentSelection(ids.filter((id) => findNode(def.root, id)));
      return;
    }
    setSession((prev) => selectNodes(prev, ids.filter((id) => findNode(getActivePage(prev).root, id))));
  }, []);

  /**
   * Edit one node in the effective root (active page, or the open subscene
   * definition). `mutate` returning the same node is a no-op. With a
   * coalesce key, rapid repeated edits (typing) replace the present
   * snapshot instead of growing history per keystroke; a null key means
   * editor-only state (hierarchy collapse) that never becomes an undo step.
   * Subscene edits auto-sync declared slots from placeholders (Q19).
   */
  const editNode = useCallback(
    (nodeId: string, mutate: (node: SceneNode) => SceneNode, coalesceKey: string | null) => {
      const current = sessionRef.current;
      const editingId = editingRef.current;
      const def = editingId ? findComponentDef(current.history.present.project, editingId) : undefined;
      if (def) {
        const node = findNode(def.root, nodeId);
        if (!node) return;
        const nextNode = mutate(node);
        if (nextNode === node) return;
        const nextDef = syncSlotsFromRoot({
          ...def,
          root: updateNode(def.root, nodeId, () => nextNode),
        });
        const nextProject = upsertComponentDef(current.history.present.project, nextDef);
        setSession(
          shouldCoalesce(coalesceKey)
            ? replaceProject(current, nextProject)
            : applyToProject(current, () => nextProject),
        );
        return;
      }
      const currentPage = getActivePage(current);
      const node = findNode(currentPage.root, nodeId);
      if (!node) return;
      const nextNode = mutate(node);
      if (nextNode === node) return;
      const nextPage = { ...currentPage, root: updateNode(currentPage.root, nodeId, () => nextNode) };
      setSession(
        shouldCoalesce(coalesceKey)
          ? replaceActivePage(current, nextPage)
          : applyToActivePage(current, () => nextPage),
      );
    },
    [shouldCoalesce],
  );

  /** Replace the whole effective root and select ids in it (structural edits). */
  const commitEffectiveRoot = useCallback(
    (nextRoot: SceneNode, selectIds: string[]) => {
      const current = sessionRef.current;
      const editingId = editingRef.current;
      const def = editingId ? findComponentDef(current.history.present.project, editingId) : undefined;
      lastEditRef.current = null;
      if (def) {
        const nextDef = syncSlotsFromRoot({ ...def, root: nextRoot });
        const nextProject = upsertComponentDef(current.history.present.project, nextDef);
        setSession(applyToProject(current, () => nextProject));
        setComponentSelection(selectIds.filter((id) => findNode(nextRoot, id)));
        return;
      }
      const currentPage = getActivePage(current);
      const applied = applyToActivePage(current, () => ({ ...currentPage, root: nextRoot }));
      setSession(selectNodes(applied, selectIds.filter((id) => findNode(nextRoot, id))));
    },
    [],
  );

  const insertEffective = useCallback(
    (node: SceneNode) => {
      const current = sessionRef.current;
      const editingId = editingRef.current;
      const def = editingId ? findComponentDef(current.history.present.project, editingId) : undefined;
      const root = def ? def.root : getActivePage(current).root;
      const selection = def ? componentSelectionRef.current : current.selection;
      const selected = selection[0] ? findNode(root, selection[0]) : undefined;
      const parent =
        selected && resolveNodeDef(selected.type).allowChildren !== false
          ? selected
          : selected
            ? (findParent(root, selected.id) ?? root)
            : root;
      commitEffectiveRoot(insertNode(root, parent.id, node), [node.id]);
    },
    [commitEffectiveRoot],
  );

  const addElement = useCallback(
    (type: string) => insertEffective(createNode(type)),
    [insertEffective],
  );

  const effectiveSelectionNow = useCallback((): string[] => {
    const current = sessionRef.current;
    return editingRef.current ? componentSelectionRef.current : current.selection;
  }, []);

  const effectiveRootNow = useCallback((): SceneNode => {
    const current = sessionRef.current;
    const def = editingRef.current
      ? findComponentDef(current.history.present.project, editingRef.current)
      : undefined;
    return def ? def.root : getActivePage(current).root;
  }, []);

  const deleteSelected = useCallback(() => {
    const root = effectiveRootNow();
    const ids = effectiveSelectionNow().filter((id) => id !== root.id);
    if (ids.length === 0) return;
    let nextRoot = root;
    for (const id of ids) nextRoot = removeNode(nextRoot, id);
    let targetId = nextRoot.id;
    outer: for (const id of ids) {
      let ancestor = findParent(root, id);
      while (ancestor) {
        if (findNode(nextRoot, ancestor.id)) {
          targetId = ancestor.id;
          break outer;
        }
        ancestor = findParent(root, ancestor.id);
      }
    }
    commitEffectiveRoot(nextRoot, [targetId]);
  }, [commitEffectiveRoot, effectiveRootNow, effectiveSelectionNow]);

  const copySelection = useCallback((): boolean => {
    const root = effectiveRootNow();
    const nodes = effectiveSelectionNow()
      .map((id) => findNode(root, id))
      .filter((node): node is SceneNode => node !== undefined && node.id !== root.id);
    setClipboard(nodes);
    return nodes.length > 0;
  }, [effectiveRootNow, effectiveSelectionNow]);

  const pasteSelection = useCallback(() => {
    const sources = clipboardRef.current;
    if (sources.length === 0) return;
    const root = effectiveRootNow();
    const { root: nextRoot, pastedIds } = pasteSubtrees(root, sources);
    commitEffectiveRoot(nextRoot, pastedIds);
  }, [commitEffectiveRoot, effectiveRootNow]);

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
        setComponentSelection((ids) => ids.filter((id) => findNode(effectiveRootNow(), id)));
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
  }, [deleteSelected, copySelection, pasteSelection, effectiveRootNow]);

  const openSubscene = useCallback((componentId: string) => {
    const def = findComponentDef(sessionRef.current.history.present.project, componentId);
    if (!def) return;
    lastEditRef.current = null;
    anchorRef.current = def.root.id;
    setEditingComponentId(componentId);
    setComponentSelection([def.root.id]);
  }, []);

  const closeSubscene = useCallback(() => {
    setEditingComponentId(null);
    setComponentSelection([]);
    anchorRef.current = null;
  }, []);

  // -- Token editor ---------------------------------------------------------

  const handleUpsertToken = useCallback(
    (groupId: string, token: Token) => {
      const current = sessionRef.current;
      const nextProject = {
        ...current.history.present.project,
        tokens: upsertToken(current.history.present.project.tokens, groupId, token),
      };
      setSession(
        shouldCoalesce(`token:${token.id}`)
          ? replaceProject(current, nextProject)
          : applyToProject(current, () => nextProject),
      );
    },
    [shouldCoalesce],
  );

  const handleRemoveToken = useCallback((tokenId: string) => {
    lastEditRef.current = null;
    setSession(
      applyToProject(sessionRef.current, (project) => ({
        ...project,
        tokens: [...removeToken(project.tokens, tokenId)],
      })),
    );
  }, []);

  // -- Components -------------------------------------------------------------

  const handleCreateFromNode = useCallback(
    (name: string, exposedProps: string[]) => {
      const current = sessionRef.current;
      const currentPage = getActivePage(current);
      const nodeId = current.selection.length === 1 ? current.selection[0] : null;
      const node = nodeId ? findNode(currentPage.root, nodeId) : undefined;
      if (!node || node.id === currentPage.root.id || node.component) return;
      const def = createComponentDefFromNode(node, { name, exposedProps });
      const instance = createInstance(def, { name: node.name });
      const next = applyToSnapshot(current, (snap) => ({
        project: upsertComponentDef(snap.project, def),
        pages: {
          ...snap.pages,
          [currentPage.id]: {
            ...currentPage,
            root: updateNode(currentPage.root, node.id, () => instance),
          },
        },
      }));
      lastEditRef.current = null;
      setSession(selectNodes(next, [instance.id]));
      anchorRef.current = instance.id;
    },
    [],
  );

  const handleNewBlankComponent = useCallback(
    (name: string) => {
      const root = createNode('stack', { name });
      const def = createComponentDef({ name, root });
      setSession(applyToSnapshot(sessionRef.current, (snap) => ({
        ...snap,
        project: upsertComponentDef(snap.project, def),
      })));
      lastEditRef.current = null;
      anchorRef.current = def.root.id;
      setEditingComponentId(def.id);
      setComponentSelection([def.root.id]);
    },
    [],
  );

  const handleInsertComponent = useCallback(
    (componentId: string) => {
      const def = findComponentDef(sessionRef.current.history.present.project, componentId);
      if (!def) return;
      insertEffective(createInstance(def));
    },
    [insertEffective],
  );

  const handleRenameComponent = useCallback(
    (componentId: string, name: string) => {
      const current = sessionRef.current;
      const nextProject = {
        ...current.history.present.project,
        components: current.history.present.project.components.map((def) =>
          def.id === componentId ? { ...def, name } : def,
        ),
      };
      setSession(
        shouldCoalesce(`component-name:${componentId}`)
          ? replaceProject(current, nextProject)
          : applyToProject(current, () => nextProject),
      );
    },
    [shouldCoalesce],
  );

  const handleToggleExposed = useCallback((componentId: string, property: string, exposed: boolean) => {
    lastEditRef.current = null;
    setSession(
      applyToSnapshot(sessionRef.current, (snap) => {
        const def = findComponentDef(snap.project, componentId);
        if (!def) return snap;
        const nextDef: ComponentDef = {
          ...def,
          exposedProps: exposed
            ? [...def.exposedProps.filter((p) => p !== property), property]
            : def.exposedProps.filter((p) => p !== property),
        };
        let project = upsertComponentDef(snap.project, nextDef);
        if (exposed) return { ...snap, project };
        // Un-exposing strips the override everywhere (pages + other defs).
        const pages = Object.fromEntries(
          Object.entries(snap.pages).map(([id, p]) => [
            id,
            { ...p, root: removeInstanceOverrides(p.root, componentId, property) },
          ]),
        );
        project = {
          ...project,
          components: project.components.map((candidate) =>
            candidate.id === componentId
              ? candidate
              : { ...candidate, root: removeInstanceOverrides(candidate.root, componentId, property) },
          ),
        };
        return { project, pages };
      }),
    );
  }, []);

  const handleDeleteComponent = useCallback(
    (componentId: string) => {
      if (editingRef.current === componentId) closeSubscene();
      lastEditRef.current = null;
      setSession(
        applyToProject(sessionRef.current, (project) => ({
          ...project,
          components: project.components.filter((def) => def.id !== componentId),
        })),
      );
    },
    [closeSubscene],
  );

  // -- Instance inspector -----------------------------------------------------

  const handleInstanceOverride = useCallback(
    (nodeId: string, property: string, value: unknown) =>
      editNode(
        nodeId,
        (n) =>
          Object.is(n.component?.overrides?.[property], value)
            ? n
            : setInstanceOverride(n, property, value as PropertyValue),
        `${nodeId}:instance:${property}`,
      ),
    [editNode],
  );

  const handleSlotAdd = useCallback(
    (nodeId: string, slotName: string, type: string) => {
      const child = createNode(type);
      editNode(
        nodeId,
        (n) => setInstanceSlot(n, slotName, [...(n.component?.slots?.[slotName] ?? []), child]),
        `${nodeId}:slot-add:${Date.now()}`,
      );
      selectEffective([child.id]);
    },
    [editNode, selectEffective],
  );

  const handleSlotRemove = useCallback(
    (nodeId: string, slotName: string, childId: string) =>
      editNode(
        nodeId,
        (n) => {
          const current = n.component?.slots?.[slotName] ?? [];
          const next = current.filter((child) => child.id !== childId);
          return next.length === current.length ? n : setInstanceSlot(n, slotName, next);
        },
        `${nodeId}:slot-remove:${Date.now()}`,
      ),
    [editNode],
  );

  const handleSlotClear = useCallback(
    (nodeId: string, slotName: string) =>
      editNode(
        nodeId,
        (n) => {
          if (!n.component?.slots?.[slotName]) return n;
          const slots = { ...n.component.slots };
          delete slots[slotName];
          return {
            ...n,
            component: {
              ...n.component,
              slots: Object.keys(slots).length > 0 ? slots : undefined,
            },
          };
        },
        `${nodeId}:slot-clear:${Date.now()}`,
      ),
    [editNode],
  );

  const handleDetach = useCallback(
    (nodeId: string) => {
      const current = sessionRef.current;
      const root = effectiveRootNow();
      const node = findNode(root, nodeId);
      const def = node?.component ? findComponentDef(current.history.present.project, node.component.componentId) : undefined;
      if (!node?.component || !def) {
        window.alert('Cannot detach: this instance’s component definition is missing.');
        return;
      }
      const detached = detachInstance(node, def);
      editNode(nodeId, () => detached, `${nodeId}:detach:${Date.now()}`);
    },
    [editNode, effectiveRootNow],
  );

  // -- Resize handles (SPEC-0002 Q20) ----------------------------------------

  const resizeAxes = useMemo(() => {
    if (!selectedNode || effectiveSelection.length !== 1) return undefined;
    if (selectedNode.component) {
      const def = findComponentDef(project, selectedNode.component.componentId);
      if (!def) return undefined;
      const axes = {
        width: def.exposedProps.includes('width'),
        height: def.exposedProps.includes('height'),
      };
      return axes.width || axes.height ? axes : undefined;
    }
    const names = new Set(resolveNodeDef(selectedNode.type).properties.map((p) => p.name));
    const axes = { width: names.has('width'), height: names.has('height') };
    return axes.width || axes.height ? axes : undefined;
  }, [selectedNode, effectiveSelection.length, project]);

  const handleResizeCommit = useCallback(
    (nodeId: string, size: { width?: string; height?: string }) => {
      editNode(
        nodeId,
        (node) => {
          if (node.component) {
            let next = node;
            if (size.width !== undefined) next = setInstanceOverride(next, 'width', size.width);
            if (size.height !== undefined) next = setInstanceOverride(next, 'height', size.height);
            return next;
          }
          const props = { ...node.props };
          if (size.width !== undefined) props.width = size.width;
          if (size.height !== undefined) props.height = size.height;
          return { ...node, props };
        },
        `${nodeId}:resize:${Date.now()}`,
      );
    },
    [editNode],
  );

  // -- Toolbar / pages ---------------------------------------------------------

  const handleNew = () => {
    if (!window.confirm('Start a new project? Unsaved changes are lost.')) return;
    recoveredFromCorrupt.current = false;
    lastEditRef.current = null;
    anchorRef.current = null;
    setClipboard([]);
    closeSubscene();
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
      closeSubscene();
      setSession(selectNodes(applyToActivePage(current, () => nextPage), [parsed.root.id]));
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not load that file.');
    }
  };

  const handleExport = () => {
    try {
      const current = sessionRef.current;
      const document = activePageAsDocument(current);
      const currentProject = current.history.present.project;
      downloadFile(
        `${slugify(document.name)}.html`,
        exportDocumentToHtml(document, {
          tokens: currentProject.tokens,
          components: currentProject.components,
        }),
        'text/html',
      );
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not export that page.');
    }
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

  const viewportPage: PageFile = editingDef
    ? {
        version: 1,
        id: '__subscene__',
        name: editingDef.name,
        slug: '',
        title: editingDef.name,
        description: editingDef.description ?? '',
        root: editingDef.root,
      }
    : page;

  const capturableNode =
    !inSubscene &&
    selectedNode &&
    selectedNode.id !== page.root.id &&
    !selectedNode.component
      ? selectedNode
      : null;

  const selectedInstanceDef =
    selectedNode?.component !== undefined
      ? findComponentDef(project, selectedNode.component.componentId)
      : undefined;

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
            disabled={inSubscene}
            onSwitch={(id) => setSession(setActivePage(sessionRef.current, id))}
            onAdd={handleAddPage}
          />
          <TokenPanel
            groups={project.tokens}
            onUpsert={handleUpsertToken}
            onRemove={handleRemoveToken}
            usageFor={tokenUsageFor}
          />
          <ComponentsPanel
            components={project.components}
            instanceCounts={instanceCounts}
            capturableNode={capturableNode}
            editingComponentId={editingComponentId}
            onCreateFromNode={handleCreateFromNode}
            onNewBlank={handleNewBlankComponent}
            onInsert={handleInsertComponent}
            onOpen={openSubscene}
            onRename={handleRenameComponent}
            onToggleExposed={handleToggleExposed}
            onDelete={handleDeleteComponent}
          />
          <ElementPalette onAdd={addElement} />
          <HierarchyPanel
            root={effectiveRoot}
            selectedIds={effectiveSelection}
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
          {editingDef && (
            <div className="subscene-banner" role="region" aria-label="Component subscene editing">
              <span>
                Editing component subscene: <strong>{editingDef.name}</strong> — edits update every instance.
              </span>
              <button type="button" className="button ghost subscene-back" onClick={closeSubscene}>
                Back to page
              </button>
            </div>
          )}
          <Viewport
            project={snapshot.project}
            page={viewportPage}
            selectedIds={effectiveSelection}
            activeBreakpointId={session.activeBreakpointId}
            onSelect={select}
            onActivateBreakpoint={(id) => setSession(setActiveBreakpoint(sessionRef.current, id))}
            onResizeCommit={handleResizeCommit}
            resizeAxes={resizeAxes}
          />
        </main>

        <aside className="panel panel-right">
          {effectiveSelection.length > 1 ? (
            <div className="inspector-empty-state">
              <div className="empty-glyph">◇</div>
              <h2>{effectiveSelection.length} nodes selected</h2>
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
          ) : selectedNode?.component ? (
            <ComponentInspector
              node={selectedNode}
              def={selectedInstanceDef}
              tokenGroups={project.tokens}
              onRename={(name) =>
                editNode(selectedNode.id, (n) => (n.name === name ? n : { ...n, name }), `${selectedNode.id}:__name`)
              }
              onDelete={deleteSelected}
              onDetach={() => handleDetach(selectedNode.id)}
              onOverride={(property, value) => handleInstanceOverride(selectedNode.id, property, value)}
              onSlotAdd={(slot, type) => handleSlotAdd(selectedNode.id, slot, type)}
              onSlotRemove={(slot, childId) => handleSlotRemove(selectedNode.id, slot, childId)}
              onSlotClear={(slot) => handleSlotClear(selectedNode.id, slot)}
              onSelectNode={(id) => selectEffective([id])}
            />
          ) : selectedNode ? (
            <Inspector
              node={selectedNode}
              canDelete={selectedNode.id !== effectiveRoot.id}
              breakpoints={snapshot.project.breakpoints}
              activeBreakpointId={session.activeBreakpointId}
              tokenGroups={project.tokens}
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
