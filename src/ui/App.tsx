import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collectAssetReferenceCounts, planAssetImport, removeAssetEntry } from '../core/assets';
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
import { assertValidSlug, createPage, createProject } from '../core/project';
import {
  bundleFromSnapshot,
  filesToProject,
  presentManifestAssetPaths,
  projectToFiles,
  snapshotKey,
  type ProjectBundle,
} from '../core/projectFiles';
import { resolveNodeDef } from '../core/registry';
import { parseDocument } from '../core/serialize';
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
import type { AssetEntry, ComponentDef, PageFile, PropertyValue, SceneNode, Token } from '../core/types';
import { createDefaultDraftStore, hashBytes } from '../lib/draft';
import { slugify } from '../lib/download';
import {
  ensureReadWritePermission,
  pickProjectFolder,
  readProjectFolder,
  supportsFileSystemAccess,
  writeProjectFolder,
  type FsDirectoryHandle,
} from '../lib/project-fs';
import { loadEditorData, saveEditorData } from '../lib/storage';
import { downloadBytes, MAX_ZIP_TOTAL_BYTES, unzipBytes, zipFiles } from '../lib/zip';
import { exportSite } from '../render/site';
import { AssetsPanel } from './AssetsPanel';
import { ComponentInspector } from './ComponentInspector';
import { ComponentsPanel } from './ComponentsPanel';
import { ElementPalette } from './ElementPalette';
import { HierarchyPanel, visibleHierarchyIds } from './HierarchyPanel';
import { Inspector } from './Inspector';
import { PageMetaPanel } from './PageMetaPanel';
import type { SelectModifiers } from './NodeView';
import { PageList } from './PageList';
import { UpdateToast } from './PwaControls';
import { TokenPanel } from './TokenPanel';
import { Toolbar } from './Toolbar';
import { Viewport } from './Viewport';

/** One draft store for the app lifetime (IndexedDB, memory fallback). */
const draftStore = createDefaultDraftStore();

/**
 * Set in localStorage when an IndexedDB draft write fails (e.g. quota):
 * the next boot then prefers the localStorage mirror over the stale IDB
 * draft instead of silently discarding newer edits (review fix #7).
 */
const IDB_DRAFT_FAILED_KEY = 'website-builder:idb-draft-failed';
/** Timestamp of the last localStorage mirror write, for boot precedence. */
const LOCAL_MIRROR_SAVED_AT_KEY = 'website-builder:project-v2-savedat';

/** Dirtycheck key incl. which manifest assets have bytes loaded (fix #15). */
function keyFor(
  project: EditorSession['history']['present']['project'],
  pages: EditorSession['history']['present']['pages'],
  assetBytes: Record<string, Uint8Array>,
): string {
  return snapshotKey(project, pages, presentManifestAssetPaths(project, assetBytes));
}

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

/** SHA-256 hashes for every asset file in a tree (platform half of dedupe, Q14). */
async function hashesForFiles(files: Record<string, Uint8Array>): Promise<Record<string, string>> {
  const hashes: Record<string, string> = {};
  for (const [path, bytes] of Object.entries(files)) {
    if (path.startsWith('assets/')) hashes[path] = await hashBytes(bytes);
  }
  return hashes;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function App() {
  const [initial] = useState(loadInitial);
  const [session, setSession] = useState<EditorSession>(initial.session);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const recoveredFromCorrupt = useRef(initial.recoveredFromCorrupt);
  const lastEditRef = useRef<{ key: string; at: number } | null>(null);

  // M4 project IO state (SPEC-0003): boot gate for the async IndexedDB draft,
  // asset bytes outside undo history (Q24), last-explicit-save key for the
  // dirty indicator (Q6/Q34), and the bound project folder (Q3/Q23).
  const [booted, setBooted] = useState(false);
  const [assetBytes, setAssetBytes] = useState<Record<string, Uint8Array>>({});
  const assetBytesRef = useRef(assetBytes);
  assetBytesRef.current = assetBytes;
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const savedKeyRef = useRef<string | null>(null);
  const [folderHandle, setFolderHandle] = useState<FsDirectoryHandle | null>(null);
  const folderHandleRef = useRef<FsDirectoryHandle | null>(null);
  const folderProjectRef = useRef<string | null>(null);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [draftFailed, setDraftFailed] = useState(false);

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

  // Boot (Q13): the IndexedDB draft wins, unless a previous boot recorded
  // that IDB writes were failing — then the newer localStorage mirror wins
  // (review fix #7). localStorage v2 is otherwise the one-time migration
  // source. A restored folder handle rebinds ONLY when it was bound to the
  // restored project id (review fix #6). A corrupt IDB draft is preserved
  // under a backup key and suppresses autosave until the first real edit.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let candidateProjectId: string | null = null;
      try {
        const corruptIdb = await draftStore.hasCorruptDraft();
        const idbFailedBefore = (() => {
          try {
            return typeof localStorage !== 'undefined' && localStorage.getItem(IDB_DRAFT_FAILED_KEY) !== null;
          } catch {
            return false;
          }
        })();
        const draft = corruptIdb ? null : await draftStore.load();
        // Newest valid source wins: compare the IDB savedAt stamp with the
        // localStorage mirror timestamp (covers kill-within-debounce too).
        const localSavedAt = (() => {
          try {
            return Number(localStorage.getItem(LOCAL_MIRROR_SAVED_AT_KEY)) || 0;
          } catch {
            return 0;
          }
        })();
        const idbStale = Boolean(draft) && localSavedAt > (draft?.savedAt ?? 0);
        if (!cancelled && draft && !idbFailedBefore && !idbStale) {
          setSession(createSession(draft.project, draft.pages));
          setAssetBytes(draft.assets);
          assetBytesRef.current = draft.assets;
          setSavedKey(draft.savedKey);
          savedKeyRef.current = draft.savedKey;
          candidateProjectId = draft.project.id;
          recoveredFromCorrupt.current = false;
        } else if (!cancelled) {
          const local = loadInitial();
          setSession(local.session);
          candidateProjectId = local.session.history.present.project.id;
          // Corrupt IDB (or corrupt localStorage): don't let the fallback
          // autosave destroy the preserved record before the first edit.
          recoveredFromCorrupt.current = corruptIdb || local.recoveredFromCorrupt;
          if ((idbFailedBefore || idbStale) && draft) setDraftFailed(true);
        }
        const stored = await draftStore.loadFolderHandle<FsDirectoryHandle>();
        if (!cancelled && stored) {
          if (stored.projectId && stored.projectId === candidateProjectId) {
            folderHandleRef.current = stored.handle;
            folderProjectRef.current = stored.projectId;
            setFolderHandle(stored.handle);
            setFolderName(stored.handle.name);
          } else {
            // Stale/mismatched binding: drop it rather than risk clobbering
            // a different project's folder on Save.
            void draftStore.clearFolderHandle().catch(() => undefined);
            setFolderName(null);
          }
        }
      } catch {
        if (!cancelled) {
          const local = loadInitial();
          setSession(local.session);
          recoveredFromCorrupt.current = local.recoveredFromCorrupt;
        }
      } finally {
        if (!cancelled) setBooted(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Boot once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draft autosave (Q2): debounced IndexedDB write of the whole draft
  // (including asset bytes) plus the localStorage mirror for the sync
  // migration path. Explicit folder/ZIP saves own the dirty key (Q34).
  // IDB failures surface in the toolbar and mark the localStorage mirror as
  // the newer source for the next boot (review fix #7).
  useEffect(() => {
    if (!booted) return;
    if (recoveredFromCorrupt.current && session.history.past.length === 0) return;
    recoveredFromCorrupt.current = false;
    saveEditorData(snapshot);
    try {
      localStorage.setItem(LOCAL_MIRROR_SAVED_AT_KEY, String(Date.now()));
    } catch {
      // Best effort.
    }
    const timer = setTimeout(() => {
      void draftStore
        .save({
          project: snapshot.project,
          pages: snapshot.pages,
          assets: assetBytesRef.current,
          savedKey: savedKeyRef.current,
          folderName: folderHandleRef.current?.name ?? null,
          folderProjectId: folderProjectRef.current,
        })
        .then(() => {
          if (draftFailed) setDraftFailed(false);
          try {
            localStorage.removeItem(IDB_DRAFT_FAILED_KEY);
          } catch {
            // Best effort.
          }
        })
        .catch(() => {
          setDraftFailed(true);
          try {
            localStorage.setItem(IDB_DRAFT_FAILED_KEY, String(Date.now()));
          } catch {
            // Best effort.
          }
        });
    }, 400);
    return () => clearTimeout(timer);
  }, [booted, snapshot, assetBytes, savedKey, folderHandle, draftFailed, session.history.past.length]);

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

  // -- M4 IO derivations -------------------------------------------------------

  const currentKey = useMemo(() => {
    try {
      return keyFor(project, snapshot.pages, assetBytes);
    } catch {
      return null;
    }
  }, [project, snapshot.pages, assetBytes]);
  const dirty = booted && (savedKey === null || currentKey === null || currentKey !== savedKey);

  const isDirtyNow = useCallback((): boolean => {
    const current = sessionRef.current.history.present;
    if (savedKeyRef.current === null) return true;
    try {
      return keyFor(current.project, current.pages, assetBytesRef.current) !== savedKeyRef.current;
    } catch {
      return true;
    }
  }, []);

  const confirmDiscard = useCallback(
    (action: string): boolean => {
      if (!isDirtyNow()) return true;
      return window.confirm(
        `You have unsaved changes that are not saved to a folder or ZIP yet. ${action} anyway? The browser draft will be replaced.`,
      );
    },
    [isDirtyNow],
  );

  const setSavedKeyBoth = useCallback((key: string | null) => {
    savedKeyRef.current = key;
    setSavedKey(key);
  }, []);

  const bindFolder = useCallback((handle: FsDirectoryHandle, projectId: string) => {
    folderHandleRef.current = handle;
    folderProjectRef.current = projectId;
    setFolderHandle(handle);
    setFolderName(handle.name);
    void draftStore.saveFolderHandle(handle, projectId).catch(() => undefined);
  }, []);

  const unbindFolder = useCallback(() => {
    folderHandleRef.current = null;
    folderProjectRef.current = null;
    setFolderHandle(null);
    setFolderName(null);
    void draftStore.clearFolderHandle().catch(() => undefined);
  }, []);

  /** Replace the session with an opened project: clean key, fresh history (Q23/Q34). */
  const adoptBundle = useCallback(
    (bundle: ProjectBundle) => {
      setClipboard([]);
      anchorRef.current = null;
      setEditingComponentId(null);
      setComponentSelection([]);
      setAssetBytes(bundle.assets);
      assetBytesRef.current = bundle.assets;
      setSession(createSession(bundle.project, bundle.pages));
      setSavedKeyBoth(keyFor(bundle.project, bundle.pages, bundle.assets));
    },
    [setSavedKeyBoth],
  );

  // Object URLs are created/revoked in an effect (never during render, so
  // StrictMode-discarded renders cannot leak URLs).
  const [assetUrls, setAssetUrls] = useState<Map<string, string>>(new Map());
  const manifestAssets = project.assets ?? [];
  useEffect(() => {
    const urls = new Map<string, string>();
    for (const asset of manifestAssets) {
      const bytes = assetBytes[asset.path];
      if (bytes) urls.set(asset.path, URL.createObjectURL(new Blob([bytes as BlobPart], { type: asset.mime ?? '' })));
    }
    setAssetUrls(urls);
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
    // manifestAssets identity changes with the project; bytes by path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.assets, assetBytes]);
  const assetUrlForPath = useCallback((path: string) => assetUrls.get(path), [assetUrls]);

  const presentAssetPaths = useMemo(() => new Set(Object.keys(assetBytes)), [assetBytes]);

  const assetRefCounts = useMemo(
    () => collectAssetReferenceCounts(project, snapshot.pages),
    [project, snapshot.pages],
  );

  // Go through the PropertyDef seam: the media source property is the one
  // whose HTML attribute is `src`, whatever its machine name is.
  const srcPropertyName = selectedNode
    ? resolveNodeDef(selectedNode.type).properties.find((p) => p.attr === 'src')?.name
    : undefined;
  const canApplyAsset = srcPropertyName !== undefined;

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
    if (!confirmDiscard('Start a new project')) return;
    recoveredFromCorrupt.current = false;
    lastEditRef.current = null;
    anchorRef.current = null;
    setClipboard([]);
    closeSubscene();
    unbindFolder();
    setAssetBytes({});
    assetBytesRef.current = {};
    setSavedKeyBoth(null);
    setSession(freshSession());
  };

  /** Save: bound folder when present, else a project ZIP download (Q5). */
  const handleSave = async () => {
    try {
      const current = sessionRef.current.history.present;
      const bundle = bundleFromSnapshot(current.project, current.pages, assetBytesRef.current);
      const files = projectToFiles(bundle);
      const key = keyFor(current.project, current.pages, assetBytesRef.current);
      const handle = folderHandleRef.current;
      if (handle) {
        const granted = await ensureReadWritePermission(handle);
        if (!granted) {
          throw new Error(
            `Permission to write folder "${handle.name}" was denied. Allow access and try Save again (the folder stays bound).`,
          );
        }
        // Defence in depth (fix #6): never overwrite a folder whose
        // project.json belongs to a different project than the bound one.
        // Only a genuinely absent project.json (freshly bound empty folder)
        // may be created; corrupt/unreadable ones refuse the save.
        let existingText: string | null = null;
        try {
          const existing = await handle.getFileHandle('project.json');
          existingText = await (await existing.getFile()).text();
        } catch (error) {
          const name = (error as { name?: string })?.name;
          const message = errorMessage(error, '');
          if (name !== 'NotFoundError' && !/notfound|not found|no such/i.test(message)) {
            throw new Error(
              `Could not verify folder "${handle.name}" before saving (${message || 'unknown error'}). Refusing to overwrite it.`,
            );
          }
        }
        if (existingText !== null) {
          let existingId: unknown;
          try {
            existingId = (JSON.parse(existingText) as { id?: unknown }).id;
          } catch {
            throw new Error(
              `Folder "${handle.name}" has an unreadable project.json. Refusing to overwrite it — fix or re-open the folder.`,
            );
          }
          if (existingId !== current.project.id) {
            throw new Error(
              `Folder "${handle.name}" contains a different project. Re-open it with Open folder to save there — refusing to overwrite it.`,
            );
          }
        }
        await writeProjectFolder(handle, files);
      } else {
        downloadBytes(`${slugify(current.project.name)}.zip`, zipFiles(files));
      }
      setSavedKeyBoth(key);
    } catch (error) {
      window.alert(errorMessage(error, 'Could not save the project.'));
    }
  };

  const handleOpenFolder = async () => {
    try {
      const picked = await pickProjectFolder();
      if (!picked) return;
      const files = await readProjectFolder(picked);
      if (!files['project.json']) {
        // Empty/non-project folder: offer to bind the current project (Q32).
        if (
          window.confirm(
            `Folder "${picked.name}" has no project.json. Use it as this project's folder? Save will write the project there.`,
          )
        ) {
          bindFolder(picked, sessionRef.current.history.present.project.id);
        }
        return;
      }
      const bundle = filesToProject(files, { hashes: await hashesForFiles(files) });
      if (!confirmDiscard('Open that folder')) return;
      adoptBundle(bundle);
      bindFolder(picked, bundle.project.id);
    } catch (error) {
      window.alert(errorMessage(error, 'Could not open that folder.'));
    }
  };

  const handleLoad = async (file: File) => {
    try {
      const isZip = file.name.toLowerCase().endsWith('.zip') || file.type === 'application/zip';
      if (isZip) {
        const files = unzipBytes(new Uint8Array(await file.arrayBuffer()));
        const bundle = filesToProject(files, { hashes: await hashesForFiles(files) });
        if (!confirmDiscard('Load that ZIP')) return;
        unbindFolder();
        adoptBundle(bundle);
        return;
      }
      // Legacy single-document JSON fallback (Q19).
      const parsed = parseDocument(await file.text());
      if (!confirmDiscard('Load that file')) return;
      const current = sessionRef.current;
      const currentPage = getActivePage(current);
      const nextPage = { ...currentPage, name: parsed.name, title: parsed.name, root: parsed.root };
      setClipboard([]);
      anchorRef.current = null;
      closeSubscene();
      unbindFolder();
      setSession(selectNodes(applyToActivePage(current, () => nextPage), [parsed.root.id]));
    } catch (error) {
      window.alert(errorMessage(error, 'Could not load that file.'));
    }
  };

  /** Export: the standalone static site as a ZIP (Q18); warnings don't block (Q17). */
  const handleExport = () => {
    try {
      const current = sessionRef.current.history.present;
      const { files, warnings } = exportSite(current.project, current.pages, assetBytesRef.current);
      downloadBytes(`${slugify(current.project.name)}-site.zip`, zipFiles(files));
      if (warnings.length > 0) {
        window.alert(`Site exported with warnings:\n${warnings.join('\n')}`);
      }
    } catch (error) {
      window.alert(errorMessage(error, 'Could not export the site.'));
    }
  };

  // -- Assets (M4) ---------------------------------------------------------------

  const handleImportAssets = async (incoming: File[]) => {
    try {
      const current = sessionRef.current;
      const working: AssetEntry[] = [...(current.history.present.project.assets ?? [])];
      const planned: AssetEntry[] = [];
      const newBytes: Record<string, Uint8Array> = {};
      let importedBytes = 0;
      for (const file of incoming) {
        // Check declared size BEFORE loading the file into memory.
        if (importedBytes + file.size > MAX_ZIP_TOTAL_BYTES) {
          throw new Error(`Importing "${file.name}" would exceed the 200 MB asset safety limit.`);
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        importedBytes += bytes.length;
        const plan = planAssetImport(working, {
          name: file.name,
          size: bytes.length,
          hash: await hashBytes(bytes),
          mime: file.type || undefined,
        });
        if (plan.deduped) {
          // Content already in the project: keep bytes only if missing.
          if (!assetBytesRef.current[plan.entry.path] && !newBytes[plan.entry.path]) {
            newBytes[plan.entry.path] = bytes;
          }
          continue;
        }
        working.push(plan.entry);
        planned.push(plan.entry);
        newBytes[plan.entry.path] = bytes;
      }
      if (Object.keys(newBytes).length > 0) {
        setAssetBytes((prev) => ({ ...prev, ...newBytes }));
      }
      if (planned.length > 0) {
        const toAdd = planned;
        // Re-read the LATEST session at apply time (review fix #16): edits
        // made while files were hashing must not be lost, and entries that
        // meanwhile became duplicates (path or hash+size) are dropped.
        setSession(
          applyToProject(sessionRef.current, (project) => {
            const currentAssets = project.assets ?? [];
            const fresh = toAdd.filter(
              (a) =>
                !currentAssets.some((e) => e.path === a.path) &&
                !(a.hash && currentAssets.some((e) => e.hash === a.hash && e.size === a.size)),
            );
            return fresh.length === 0 && currentAssets === project.assets
              ? project
              : { ...project, assets: [...currentAssets, ...fresh] };
          }),
        );
      }
      lastEditRef.current = null;
    } catch (error) {
      window.alert(errorMessage(error, 'Could not import those assets.'));
    }
  };

  const handleDeleteAsset = (path: string) => {
    const current = sessionRef.current.history.present;
    const refs = collectAssetReferenceCounts(current.project, current.pages).get(path) ?? 0;
    if (refs > 0) {
      window.alert(`Cannot delete "${path}": it is still referenced ${refs} time${refs === 1 ? '' : 's'}. Remove those references first.`);
      return;
    }
    if (!window.confirm(`Remove asset "${path}" from the project?`)) return;
    lastEditRef.current = null;
    // Bytes stay in the session map so undoing the delete restores a working
    // asset; project files are written from the manifest only (Q24).
    setSession(
      applyToProject(sessionRef.current, (project) => ({
        ...project,
        assets: removeAssetEntry(project.assets ?? [], path),
      })),
    );
  };

  const handleApplyAsset = useCallback(
    (path: string) => {
      if (!selectedNode || !srcPropertyName) return;
      const property = srcPropertyName;
      editNode(
        selectedNode.id,
        (n) => (n.props[property] === path ? n : { ...n, props: { ...n.props, [property]: path } }),
        `${selectedNode.id}:asset:${Date.now()}`,
      );
    },
    [editNode, selectedNode, srcPropertyName],
  );

  // -- Page metadata + project settings (M4) --------------------------------------

  const handlePageField = useCallback(
    (field: 'name' | 'title' | 'description' | 'socialImage', value: string) => {
      const current = sessionRef.current;
      const currentPage = getActivePage(current);
      const nextPage: PageFile =
        field === 'socialImage'
          ? value.trim() === ''
            ? { ...currentPage, socialImage: undefined }
            : { ...currentPage, socialImage: value }
          : { ...currentPage, [field]: value };
      setSession(
        shouldCoalesce(`page-meta:${field}`)
          ? replaceActivePage(current, nextPage)
          : applyToActivePage(current, () => nextPage),
      );
    },
    [shouldCoalesce],
  );

  const handleSlugChange = useCallback((slug: string): string | undefined => {
    const current = sessionRef.current;
    const currentPage = getActivePage(current);
    if (currentPage.slug === '') return 'The home page slug is fixed at /.';
    if (slug === '') return 'Slug cannot be empty — only the home page lives at /.';
    try {
      assertValidSlug(slug);
    } catch (error) {
      return errorMessage(error, 'Invalid slug.');
    }
    if (current.history.present.project.pages.some((e) => e.id !== currentPage.id && e.slug === slug)) {
      return `A page with slug "/${slug}" already exists.`;
    }
    if (slug === 'index' && current.history.present.project.pages.some((e) => e.slug === '')) {
      return 'Slug "index" is reserved for the home page file (pages/index.json).';
    }
    lastEditRef.current = null;
    setSession(
      applyToSnapshot(current, (snap) => ({
        project: {
          ...snap.project,
          pages: snap.project.pages.map((e) => (e.id === currentPage.id ? { ...e, slug } : e)),
        },
        pages: { ...snap.pages, [currentPage.id]: { ...getActivePage(current), slug } },
      })),
    );
    return undefined;
  }, []);

  const handleSettingsField = useCallback(
    (field: 'name' | 'baseUrl' | 'language' | 'favicon', value: string): string | undefined => {
      const current = sessionRef.current;
      const currentProject = current.history.present.project;
      let nextProject = currentProject;
      if (field === 'name') {
        nextProject = { ...currentProject, name: value };
      } else if (field === 'language') {
        if (!value.trim()) return 'Language must not be empty.';
        nextProject = { ...currentProject, settings: { ...currentProject.settings, language: value.trim() } };
      } else if (field === 'baseUrl') {
        const trimmed = value.trim().replace(/\/+$/, '');
        if (trimmed !== '') {
          try {
            const url = new URL(trimmed);
            if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('protocol');
          } catch {
            return 'Enter an http(s) URL, e.g. https://example.com';
          }
        }
        const settings = { ...currentProject.settings };
        if (trimmed === '') delete settings.baseUrl;
        else settings.baseUrl = trimmed;
        nextProject = { ...currentProject, settings };
      } else {
        const settings = { ...currentProject.settings };
        if (value.trim() === '') delete settings.favicon;
        else settings.favicon = value;
        nextProject = { ...currentProject, settings };
      }
      setSession(
        shouldCoalesce(`settings:${field}`)
          ? replaceProject(current, nextProject)
          : applyToProject(current, () => nextProject),
      );
      return undefined;
    },
    [shouldCoalesce],
  );

  const handleAddPage = () => {
    const name = window.prompt('Page name');
    if (!name?.trim()) return;
    const slug = slugify(name);
    const current = sessionRef.current;
    if (getSnapshot(current).project.pages.some((entry) => entry.slug === slug)) {
      window.alert(`A page with slug "/${slug}" already exists.`);
      return;
    }
    if (slug === 'index' && getSnapshot(current).project.pages.some((entry) => entry.slug === '')) {
      window.alert('Slug "index" is reserved for the home page file (pages/index.json).');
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

  if (!booted) {
    return (
      <div className="app-shell app-loading">
        <p role="status">Loading your project…</p>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Toolbar
        canUndo={session.history.past.length > 0}
        canRedo={session.history.future.length > 0}
        onUndo={() => setSession(undoSession)}
        onRedo={() => setSession(redoSession)}
        onNew={handleNew}
        onSave={() => void handleSave()}
        onLoad={(file) => void handleLoad(file)}
        onOpenFolder={() => void handleOpenFolder()}
        onExport={handleExport}
        folderName={folderName}
        fsaSupported={supportsFileSystemAccess()}
        dirty={dirty}
        draftFailed={draftFailed}
      />
      <UpdateToast />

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
          <AssetsPanel
            assets={project.assets ?? []}
            presentPaths={presentAssetPaths}
            refCounts={assetRefCounts}
            canApply={canApplyAsset}
            onImport={(files) => void handleImportAssets(files)}
            onApply={handleApplyAsset}
            onDelete={handleDeleteAsset}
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
            assetUrlForPath={assetUrlForPath}
          />
        </main>

        <aside className="panel panel-right">
          {!inSubscene && (
            <PageMetaPanel
              key={`${page.id}:${project.id}:${page.slug}:${project.settings.baseUrl ?? ''}`}
              page={page}
              project={project}
              onPageField={handlePageField}
              onSlugChange={handleSlugChange}
              onSettingsField={handleSettingsField}
            />
          )}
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
