import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { collectAssetReferenceCounts, planAssetImport, removeAssetEntry } from '../core/assets';
import { clearOverride, resolveEffectiveProps, setOverride } from '../core/breakpoints';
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
import { canBeChildOf, findConstraintViolations } from '../core/constraints';
import {
  createNode,
  findNode,
  findParent,
  groupSelection,
  indentNode,
  insertNode,
  moveNodes,
  outdentNode,
  pasteSubtrees,
  rangeSelection,
  removeNode,
  resolveDropTarget,
  setCollapsedSubtree,
  swapWithSibling,
  ungroupNode,
  uid,
  updateNode,
  type DropZone,
} from '../core/document';
import type { PresetKind } from '../elements/presets';
import { assertValidPrintFormat, assertValidSlug, createPage, createProject } from '../core/project';
import { getCollection } from '../core/collections';
// Project bundle <-> file-tree IO loads on demand (save/open/load).
import type { ProjectBundle } from '../core/projectFiles';
import { presentManifestAssetPaths, snapshotKey } from '../core/snapshot-key';
import { isInlineNodeType, resolveNodeDef } from '../core/registry';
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
  removePage,
  replaceActivePage,
  replaceProject,
  selectNodes,
  setActiveBreakpoint,
  setActivePage,
  undoSession,
  type EditorSession,
} from '../core/session';
import type { AnimationClip } from '../core/animations';
import { countStylePresetUses } from '../core/style-presets';
import type { StylePreset } from '../core/types';
import { collectConnections } from '../core/connections';
import { collectGroups, uniqueNameCollisions } from '../core/groups';
import {
  collectTokenUsages,
  removeToken,
  upsertToken,
  type TokenUsageEntry,
} from '../core/tokens';
import {
  isPseudoType,
  type AssetEntry,
  type ComponentDef,
  type InteractiveState,
  type NodeAction,
  type PageFile,
  type ProjectFile,
  type PropertyValue,
  type SceneNode,
  type Token,
} from '../core/types';
import { createDefaultDraftStore, hashBytes } from '../lib/draft';
import { downloadBytes, MAX_ZIP_TOTAL_BYTES, slugify } from '../lib/download';
import { supportsFileSystemAccess } from '../lib/fs-support';
import type { FsDirectoryHandle } from '../lib/project-fs';
// The folder adapter loads on demand: it is only needed when the user opens or
// saves a project folder / exports to one (SPEC-0008 A1 initial-bundle budget).
import { loadEditorData, saveEditorData } from '../lib/storage';
// Site exporter + zip codec load on demand (SPEC-0008 A1 initial-bundle budget):
// import('../render/site') / import('../lib/zip') at export/load/save time.
// Deferred surfaces (SPEC-0008 A1): loaded on first use, not in the initial bundle.
const AssetsPanel = lazy(() => import('./AssetsPanel').then((m) => ({ default: m.AssetsPanel })));
import { BottomDrawer } from './BottomDrawer';
const ComponentInspector = lazy(() =>
  import('./ComponentInspector').then((m) => ({ default: m.ComponentInspector })),
);
const ComponentsPanel = lazy(() => import('./ComponentsPanel').then((m) => ({ default: m.ComponentsPanel })));
const HierarchyMenus = lazy(() => import('./HierarchyMenus').then((m) => ({ default: m.HierarchyMenus })));
import { HierarchyPanel, visibleHierarchyIds } from './HierarchyPanel';
const Inspector = lazy(() => import('./Inspector').then((m) => ({ default: m.Inspector })));
const NewPrintDialog = lazy(() => import('./NewPrintDialog').then((m) => ({ default: m.NewPrintDialog })));
const PageMetaPanel = lazy(() => import('./PageMetaPanel').then((m) => ({ default: m.PageMetaPanel })));
const NodeContextMenu = lazy(() =>
  import('./NodeContextMenu').then((m) => ({ default: m.NodeContextMenu })),
);
// Drag-path positioning helpers and the arrange apply logic stay in the
// initial graph; the command catalogue they feed loads with the inspector.
import { isPositionedNode, shiftPositionProps, stackOrderSwap } from './arrange-position';
import { applyArrangeScoped } from './arrange';
import type { ArrangeCommand } from './arrange-catalog';
import type { SelectModifiers } from './NodeView';
import { PageList } from './PageList';
const NameDialog = lazy(() => import('./NameDialog').then((m) => ({ default: m.NameDialog })));
import { createAnimPreviewStore } from './anim-preview';
import { clampPanelWidth } from './panel-resize';
const UpdateToast = lazy(() => import('./PwaUpdateToast').then((m) => ({ default: m.UpdateToast })));
const TokenPanel = lazy(() => import('./TokenPanel').then((m) => ({ default: m.TokenPanel })));
const AnimationPanel = lazy(() => import('./AnimationPanel').then((m) => ({ default: m.AnimationPanel })));
import { Toolbar } from './Toolbar';
import { useDialogFocus } from './useDialogFocus';
import { Viewport, type ResizeCommit } from './Viewport';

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
/**
 * Autosave throttle: persisting stringifies the whole draft on the main
 * thread, so writes are spaced out instead of running per keystroke. The
 * trailing edit still lands within this window once typing pauses.
 */
const PERSIST_INTERVAL_MS = 1000;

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

/** Structural subset of React's PointerEvent used by the drag starters. */
interface ReactPointerEventLike {
  clientX: number;
  clientY: number;
  button: number;
  pointerId?: number;
  currentTarget?: Element | null;
}

/**
 * Draggable divider between a side panel and the workspace. Pointer drag
 * resizes continuously; the separator is focusable and Arrow keys resize
 * from the keyboard (WCAG 2.2 target size not required for a 4px seam that
 * also responds to keys).
 */
function PanelResizer({
  side,
  width,
  onResize,
}: {
  side: 'left' | 'right';
  width: number;
  onResize: (width: number) => void;
}) {
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const deltaFor = (dx: number) => (side === 'left' ? dx : -dx);
  const begin = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragRef.current = { startX: event.clientX, startWidth: width };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    onResize(clampPanelWidth(drag.startWidth + deltaFor(event.clientX - drag.startX)));
  };
  const end = () => {
    dragRef.current = null;
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${side} panel`}
      tabIndex={0}
      className={`panel-resizer is-${side}`}
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        onResize(clampPanelWidth(width + deltaFor(event.key === 'ArrowRight' ? 16 : -16)));
      }}
    />
  );
}

export function App() {
  const [initial] = useState(loadInitial);
  const [session, setSession] = useState<EditorSession>(initial.session);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const recoveredFromCorrupt = useRef(initial.recoveredFromCorrupt);
  const lastEditRef = useRef<{ key: string; at: number } | null>(null);
  const lastPersistRef = useRef(0);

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
  const [leftPanelWidth, setLeftPanelWidth] = useState(280);
  const [rightPanelWidth, setRightPanelWidth] = useState(330);
  const [focusProperty, setFocusProperty] = useState<{
    nodeId: string;
    property: string;
    signal: number;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    nodeId: string;
    x: number;
    y: number;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [printDialog, setPrintDialog] = useState<{ mode: 'create' } | { mode: 'edit' } | null>(null);
  const [componentsOpen, setComponentsOpen] = useState(false);
  /** Bumped by the "+" shortcut to open the hierarchy add popover. */
  const [addMenuSignal, setAddMenuSignal] = useState(0);
  /** Naming dialog reused by page and component creation (no window.prompt). */
  const [nameDialog, setNameDialog] = useState<
    | { kind: 'page' }
    | { kind: 'component-from-selection' }
    | { kind: 'component-blank' }
    | null
  >(null);

  // M6 editor completeness state: transient status messages (constraint
  // blocks etc.), Preview mode, snap toggle (shared viewport/pixel-drag),
  // live drop indicator, and drag bookkeeping (click suppression after a
  // completed drag so the trailing click doesn't re-select/add).
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  // Animation pose lives in an external store, not React state: playback at
  // 60fps re-renders only the canvas subscriber, never the whole editor.
  const [animPreview] = useState(createAnimPreviewStore);
  useEffect(() => {
    animPreview.set(null, 0);
  }, [animPreview, session.activePageId]);

  // Prefetch deferred inspector chunks after first paint (still out of the
  // initial budget graph — SPEC-0008 A1 headroom for parity UI).
  useEffect(() => {
    void import('./Inspector');
    void import('./ComponentInspector');
  }, []);
  const [snapOn, setSnapOn] = useState(true);
  const [dropTarget, setDropTarget] = useState<{ id: string; zone: DropZone } | null>(null);
  const [dragGhost, setDragGhost] = useState<{ x: number; y: number; label: string } | null>(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  /**
   * Swallow the click that follows a completed drag. The flag is also cleared
   * on a timer: when no trailing click arrives (drop outside the canvas,
   * browser-suppressed click) it must not eat the next unrelated click.
   */
  const suppressNextClick = useCallback(() => {
    suppressClickRef.current = true;
    if (suppressClickTimerRef.current !== null) window.clearTimeout(suppressClickTimerRef.current);
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressClickTimerRef.current = null;
    }, 500);
  }, []);
  const showMessage = useCallback((text: string) => setStatusMessage(text), []);
  // Modal focus contracts for the two shell dialogs (focus in, trap, restore).
  const settingsDialogRef = useDialogFocus<HTMLDivElement>(() => setSettingsOpen(false), settingsOpen);
  const componentsDialogRef = useDialogFocus<HTMLDivElement>(() => setComponentsOpen(false), componentsOpen);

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
    // Throttled, not debounced: a burst of keystrokes persists at most once
    // per interval, and the final edit flushes within the interval on pause.
    const wait = Math.max(0, PERSIST_INTERVAL_MS - (Date.now() - lastPersistRef.current));
    const timer = setTimeout(() => {
      lastPersistRef.current = Date.now();
      // The synchronous localStorage mirror is the expensive part; it used
      // to run on every keystroke. Keep it beside the async IDB write.
      saveEditorData(snapshot);
      try {
        localStorage.setItem(LOCAL_MIRROR_SAVED_AT_KEY, String(Date.now()));
      } catch {
        // Best effort.
      }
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
    }, wait);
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

  // One memoized usage walk per document change (SPEC-0007 S2), replacing
  // per-token full-tree walks on every render; counts include stateProps.
  const tokenUsages = useMemo(() => collectTokenUsages(project, snapshot.pages), [project, snapshot.pages]);

  const presetUses = useMemo(() => {
    const map = new Map<string, number>();
    for (const preset of project.stylePresets ?? []) {
      map.set(preset.id, countStylePresetUses(project, snapshot.pages, preset));
    }
    return map;
  }, [project, snapshot.pages]);
  // -- M4 IO derivations -------------------------------------------------------

  // The dirty key serializes the whole document, so it is computed after a
  // short pause instead of on every keystroke (the badge may lag one edit;
  // isDirtyNow() still answers synchronously for save/discard checks).
  const [currentKey, setCurrentKey] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        setCurrentKey(keyFor(project, snapshot.pages, assetBytes));
      } catch {
        setCurrentKey(null);
      }
    }, 300);
    return () => clearTimeout(timer);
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
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return;
      }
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
        selected && canBeChildOf(selected, node.type)
          ? selected
          : selected
            ? (findParent(root, selected.id) ?? root)
            : root;
      try {
        commitEffectiveRoot(insertNode(root, parent.id, node), [node.id]);
      } catch (error) {
        showMessage(errorMessage(error, 'That element cannot be placed there.'));
      }
    },
    [commitEffectiveRoot, showMessage],
  );

  const addElement = useCallback(
    (type: string) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return;
      }
      insertEffective(createNode(type));
    },
    [insertEffective],
  );

  const addPreset = useCallback(
    async (kind: PresetKind) => {
      const { createPreset } = await import('../elements/presets');
      insertEffective(createPreset(kind));
    },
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
    const { root: nextRoot, pastedIds, skipped } = pasteSubtrees(root, sources);
    if (pastedIds.length > 0) commitEffectiveRoot(nextRoot, pastedIds);
    if (skipped.length > 0) {
      showMessage(
        `Paste blocked — ${skipped[0]}${skipped.length > 1 ? ` (+${skipped.length - 1} more)` : ''}`,
      );
    }
  }, [commitEffectiveRoot, effectiveRootNow, showMessage]);

  const groupSelectionAction = useCallback(() => {
    const root = effectiveRootNow();
    const ids = effectiveSelectionNow().filter((id) => id !== root.id);
    if (ids.length === 0) return;
    try {
      const { root: nextRoot, wrapperId } = groupSelection(root, ids);
      if (wrapperId) commitEffectiveRoot(nextRoot, [wrapperId]);
    } catch (error) {
      showMessage(errorMessage(error, 'Could not group the selection.'));
    }
  }, [commitEffectiveRoot, effectiveRootNow, effectiveSelectionNow, showMessage]);

  const ungroupSelectionAction = useCallback(() => {
    const root = effectiveRootNow();
    const id = effectiveSelectionNow()[0];
    if (!id || id === root.id) return;
    try {
      commitEffectiveRoot(ungroupNode(root, id), [id]);
    } catch (error) {
      showMessage(errorMessage(error, 'Could not ungroup.'));
    }
  }, [commitEffectiveRoot, effectiveRootNow, effectiveSelectionNow, showMessage]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A modal owns the keyboard: Delete must not remove nodes behind it and
      // document undo must not run while the user is inside a dialog.
      if (event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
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
      if (!isTyping && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'g') {
        event.preventDefault();
        if (event.shiftKey) ungroupSelectionAction();
        else groupSelectionAction();
        return;
      }
      if (event.key === '+' && !isTyping) {
        // Documented in the inspector empty state: opens the add popover.
        event.preventDefault();
        setAddMenuSignal((signal) => signal + 1);
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && !isTyping) {
        event.preventDefault();
        deleteSelected();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteSelected, copySelection, pasteSelection, effectiveRootNow, groupSelectionAction, ungroupSelectionAction]);

  // -- M6 structural ops (drag suite, reorder, grouping) ---------------------

  const moveSelectionTo = useCallback(
    (ids: string[], targetId: string, zone: DropZone) => {
      const root = effectiveRootNow();
      const resolved = resolveDropTarget(root, targetId, zone);
      if (!resolved) return;
      try {
        const nextRoot = moveNodes(root, ids, resolved.parentId, resolved.index, resolved.list);
        commitEffectiveRoot(nextRoot, ids.filter((id) => findNode(nextRoot, id)));
      } catch (error) {
        showMessage(errorMessage(error, 'That move is not allowed there.'));
      }
    },
    [commitEffectiveRoot, effectiveRootNow, showMessage],
  );

  const moveNodeOp = useCallback(
    (id: string, op: 'up' | 'down' | 'indent' | 'outdent') => {
      const root = effectiveRootNow();
      if (!findNode(root, id) || id === root.id) return;
      try {
        const nextRoot =
          op === 'up'
            ? swapWithSibling(root, id, -1)
            : op === 'down'
              ? swapWithSibling(root, id, 1)
              : op === 'indent'
                ? indentNode(root, id)
                : outdentNode(root, id);
        commitEffectiveRoot(nextRoot, [id]);
      } catch (error) {
        showMessage(errorMessage(error, 'That move is not allowed.'));
      }
    },
    [commitEffectiveRoot, effectiveRootNow, showMessage],
  );

  const expandAll = useCallback(
    (collapsed: boolean) => {
      const root = effectiveRootNow();
      commitEffectiveRoot(setCollapsedSubtree(root, collapsed), effectiveSelectionNow());
    },
    [commitEffectiveRoot, effectiveRootNow, effectiveSelectionNow],
  );

  const togglePseudo = useCallback(
    (nodeId: string, kind: 'before' | 'after', enabled: boolean) => {
      const root = effectiveRootNow();
      const node = findNode(root, nodeId);
      if (!node) return;
      const type = kind === 'before' ? 'pseudo-before' : 'pseudo-after';
      const existing = node.children.find((child) => child.type === type);
      if (enabled && !existing) {
        const pseudo = createNode(type);
        try {
          const index = kind === 'before' ? 0 : node.children.length;
          commitEffectiveRoot(insertNode(root, nodeId, pseudo, index), [pseudo.id]);
        } catch (error) {
          showMessage(errorMessage(error, 'Pseudo elements cannot be added there.'));
        }
      } else if (!enabled && existing) {
        commitEffectiveRoot(removeNode(root, existing.id), [nodeId]);
      }
    },
    [commitEffectiveRoot, effectiveRootNow, showMessage],
  );

  const setNodeStateProp = useCallback(
    (nodeId: string, state: InteractiveState, property: string, value: unknown) => {
      editNode(
        nodeId,
        (n) => ({
          ...n,
          stateProps: {
            ...n.stateProps,
            [state]: { ...(n.stateProps?.[state] ?? {}), [property]: value as PropertyValue },
          },
        }),
        `${nodeId}:state:${state}:${property}`,
      );
    },
    [editNode],
  );

  const setNodeContent = useCallback(
    (nodeId: string, property: string, value: string) => {
      editNode(
        nodeId,
        (n) =>
          n.props[property] === value
            ? n
            : { ...n, props: { ...n.props, [property]: value as PropertyValue } },
        `${nodeId}:${property}`,
      );
    },
    [editNode],
  );

  const requestFieldEdit = useCallback(
    (nodeId: string, property: string) => {
      selectEffective([nodeId]);
      setFocusProperty({ nodeId, property, signal: Date.now() });
    },
    [selectEffective],
  );

  const arrangeNode = useCallback(
    (nodeId: string, command: ArrangeCommand) => {
      const current = sessionRef.current;
      const root = effectiveRootNow();
      const parent = findParent(root, nodeId);
      const breakpointId =
        getActivePage(current).kind === 'print' ? null : current.activeBreakpointId;
      editNode(
        nodeId,
        (n) =>
          applyArrangeScoped(n, command, { parent, isRoot: nodeId === root.id }, breakpointId, project.breakpoints),
        `${nodeId}:arrange:${command}:${Date.now()}`,
      );
    },
    [editNode, effectiveRootNow, project.breakpoints],
  );

  const openNodeContextMenu = useCallback(
    (nodeId: string, x: number, y: number) => {
      selectEffective([nodeId]);
      setContextMenu({ nodeId, x, y });
    },
    [selectEffective],
  );

  const setNodeActions = useCallback(
    (nodeId: string, actions: NodeAction[]) => {
      editNode(
        nodeId,
        (n) => ({ ...n, actions: actions.length > 0 ? actions : undefined }),
        `${nodeId}:actions:${Date.now()}`,
      );
    },
    [editNode],
  );

  /** Zone from clientY within a rect (mirrors HierarchyPanel.zoneFromPointer). */
  const zoneForPointer = (clientY: number, rect: { top: number; height: number }): DropZone => {
    const relative = (clientY - rect.top) / Math.max(1, rect.height);
    if (relative < 1 / 3) return 'before';
    if (relative > 2 / 3) return 'after';
    return 'inside';
  };

  /** Model node id under a point on the canvas, resolving expanded instance ids. */
  const canvasTargetAt = useCallback(
    (clientX: number, clientY: number): { id: string; zone: DropZone } | null => {
      const root = effectiveRootNow();
      // Walk the element stack: drops must land even when editor chrome
      // (viewport controls, toasts) floats over the canvas at the point.
      const stack: Element[] =
        typeof document.elementsFromPoint === 'function'
          ? document.elementsFromPoint(clientX, clientY)
          : ([document.elementFromPoint(clientX, clientY)].filter(Boolean) as Element[]);
      let el: HTMLElement | null = null;
      let canvasEl: HTMLElement | null = null;
      for (const candidate of stack) {
        const nodeEl = candidate.closest?.('[data-node-id]') as HTMLElement | null;
        if (nodeEl?.dataset.nodeId) {
          el = nodeEl;
          break;
        }
        if (!canvasEl) {
          canvasEl = candidate.closest?.('[data-canvas-root-id]') as HTMLElement | null;
          if (canvasEl) break;
        }
      }
      if (!el?.dataset.nodeId) {
        // Empty frame space (below/short of the rendered root content):
        // dropping there means "inside the page root" — the natural
        // palette/component drop target (post-M6 fix).
        const rootId = canvasEl?.dataset.canvasRootId;
        if (rootId && findNode(root, rootId)) return { id: rootId, zone: 'inside' };
        return null;
      }
      let modelId = el.dataset.nodeId;
      if (!findNode(root, modelId)) {
        const cut = modelId.lastIndexOf('__');
        if (cut >= 0) modelId = modelId.slice(cut + 2);
      }
      if (!findNode(root, modelId)) return null;
      if (isPseudoType(findNode(root, modelId)?.type ?? '')) return null;
      return { id: modelId, zone: zoneForPointer(clientY, el.getBoundingClientRect()) };
    },
    [effectiveRootNow],
  );

  /** Hierarchy row under a point (palette/component drops into the tree). */
  const hierarchyTargetAt = useCallback(
    (clientX: number, clientY: number): { id: string; zone: DropZone } | null => {
      const row = document
        .elementFromPoint(clientX, clientY)
        ?.closest?.('[data-tree-id]') as HTMLElement | null;
      if (!row?.dataset.treeId) return null;
      return { id: row.dataset.treeId, zone: zoneForPointer(clientY, row.getBoundingClientRect()) };
    },
    [],
  );

  const insertTargetAt = useCallback(
    (clientX: number, clientY: number) => hierarchyTargetAt(clientX, clientY) ?? canvasTargetAt(clientX, clientY),
    [hierarchyTargetAt, canvasTargetAt],
  );

  // Palette/component drag-out (Req 11): pointerdown records, crossing 4px
  // drags an insertion indicator over the canvas or hierarchy; drop inserts
  // at the resolved target (empty frame space = inside the page root).
  // Click-add retained (plain click still adds/inserts).
  const beginInsertDrag = useCallback(
    (
      create: () => SceneNode | null,
      label: string,
      event: {
        clientX: number;
        clientY: number;
        button: number;
        pointerId?: number;
        currentTarget?: Element | null;
      },
    ) => {
      if (event.button !== 0) return;
      // Real-browser hardening (post-M6 owner report; synthetic CDP drags
      // masked this): some browsers apply implicit pointer capture to the
      // pressed button, which can swallow/retarget the drag sequence.
      // Release it so moves/ups hit-test the canvas normally.
      try {
        if (event.currentTarget && typeof event.pointerId === 'number') {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // No capture held — nothing to release.
      }
      const startX = event.clientX;
      const startY = event.clientY;
      let active = false;
      let cancelled = false;
      const onMove = (moveEvent: PointerEvent) => {
        if (!active && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 4) return;
        active = true;
        moveEvent.preventDefault();
        setDragGhost({ x: moveEvent.clientX, y: moveEvent.clientY, label });
        setDropTarget(insertTargetAt(moveEvent.clientX, moveEvent.clientY));
      };
      const cleanup = () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onCancel, true);
        window.removeEventListener('keydown', onKey, true);
        setDropTarget(null);
        setDragGhost(null);
      };
      const onCancel = () => {
        cancelled = true;
        cleanup();
      };
      const onUp = (upEvent: PointerEvent) => {
        const wasActive = active && !cancelled;
        cleanup();
        if (!wasActive) return;
        suppressNextClick();
        const root = effectiveRootNow();
        const target = insertTargetAt(upEvent.clientX, upEvent.clientY);
        if (!target) {
          showMessage('Drop the element onto a frame or hierarchy row to insert it.');
          return;
        }
        const resolved = resolveDropTarget(root, target.id, target.zone);
        if (!resolved) return;
        const child = create();
        if (!child) return;
        try {
          const nextRoot = insertNode(root, resolved.parentId, child, resolved.index);
          commitEffectiveRoot(nextRoot, [child.id]);
        } catch (error) {
          showMessage(errorMessage(error, 'That element cannot be placed there.'));
        }
      };
      const onKey = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key === 'Escape') {
          cancelled = true;
          cleanup();
        }
      };
      // Capture-phase window listeners: immune to stopPropagation by any
      // intermediate handler between the pointer and the window.
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onCancel, true);
      window.addEventListener('keydown', onKey, true);
    },
    [insertTargetAt, commitEffectiveRoot, effectiveRootNow, showMessage],
  );

  const handlePaletteDragStart = useCallback(
    (type: string, event: ReactPointerEventLike) => {
      // Context-bound elements (owner, post-M6): warn up front that they
      // need a matching parent — dropping on the bare page root will be
      // rejected by the nesting constraints.
      const def = resolveNodeDef(type);
      if (def.type === 'component-slot') {
        showMessage('Slot placeholders only work inside component definitions — drop it in a subscene, not on the page.');
      } else if ((def.allowedParentTypes?.length ?? 0) > 0) {
        const parents = def.allowedParentTypes
          ?.map((parentType) => resolveNodeDef(parentType).label)
          .join(' or ');
        showMessage(`⚠ ${def.label} needs a ${parents} parent — drop it on one, or select the parent first and click.`);
      }
      beginInsertDrag(() => createNode(type), def.label, event);
    },
    [beginInsertDrag, showMessage],
  );

  const parsePx = (value: unknown): number | null => {
    if (typeof value !== 'string') return null;
    const match = value.trim().match(/^(-?[\d.]+)px$/);
    return match ? Number(match[1]) : null;
  };
  const snapPx = (value: number): number => (snapOn ? Math.round(value / 8) * 8 : Math.round(value));

  // Canvas body-drag (Req 13/24): flow nodes tree-move (drop indicator,
  // Esc cancels, constraints enforced); absolute/anchored nodes pixel-drag
  // their anchor offsets (8px snap when on); relative nodes update their
  // translate dx/dy. 4px threshold so clicks still select.
  // Modifier move (owner, post-M6): holding Alt/Ctrl/Meta while dragging a
  // flow node moves it visually (translate dx/dy) WITHOUT touching the
  // hierarchy — the Photoshop-style nudge; releasing the modifier drags
  // the tree as usual.
  const handleCanvasNodePointerDown = useCallback(
    (
      nodeId: string,
      event: {
        clientX: number;
        clientY: number;
        button: number;
        target: EventTarget;
        altKey?: boolean;
        ctrlKey?: boolean;
        metaKey?: boolean;
      },
    ) => {
      if (event.button !== 0 || previewMode) return;
      const targetEl = event.target as HTMLElement | null;
      if (targetEl?.closest?.('.resize-handle')) return;
      const root = effectiveRootNow();
      const node = findNode(root, nodeId);
      if (!node || node.id === root.id) return;
      const position = typeof node.props.position === 'string' ? node.props.position : 'static';
      const anchor = typeof node.props.anchor === 'string' ? node.props.anchor : '';
      const modifierMove = Boolean(event.altKey || event.ctrlKey || event.metaKey);
      const mode: 'pixel' | 'relative' | 'tree' =
        anchor !== '' || position === 'absolute'
          ? 'pixel'
          : position === 'relative' || modifierMove
            ? 'relative'
            : 'tree';
      const startX = event.clientX;
      const startY = event.clientY;
      // Canvas scale (screen px per content px) from the frame geometry.
      const canvasEl = targetEl?.closest?.('.viewport-canvas') as HTMLElement | null;
      const activeBp = sessionRef.current.activeBreakpointId
        ? project.breakpoints.find((bp) => bp.id === sessionRef.current.activeBreakpointId)
        : undefined;
      const scale =
        canvasEl && activeBp ? canvasEl.getBoundingClientRect().width / activeBp.width : 1;
      const origTx = parsePx(node.props['translate-x']) ?? 0;
      const origTy = parsePx(node.props['translate-y']) ?? 0;
      let active = false;
      let cancelled = false;
      const onMove = (moveEvent: PointerEvent) => {
        if (!active && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 4) return;
        active = true;
        if (mode === 'tree') {
          setDropTarget(canvasTargetAt(moveEvent.clientX, moveEvent.clientY));
        }
      };
      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('keydown', onKey, true);
        setDropTarget(null);
      };
      const onUp = (upEvent: PointerEvent) => {
        const wasActive = active && !cancelled;
        cleanup();
        if (!wasActive) return;
        suppressNextClick();
        selectEffective([nodeId]);
        if (mode === 'tree') {
          const target = canvasTargetAt(upEvent.clientX, upEvent.clientY);
          if (!target || target.id === nodeId) return;
          moveSelectionTo([nodeId], target.id, target.zone);
          return;
        }
        const dx = snapPx((upEvent.clientX - startX) / scale);
        const dy = snapPx((upEvent.clientY - startY) / scale);
        if (dx === 0 && dy === 0) return;
        if (mode === 'pixel') {
          editNode(
            nodeId,
            (n) => {
              const patch = shiftPositionProps(n.props, dx, dy);
              return patch ? { ...n, props: { ...n.props, ...patch } } : n;
            },
            `${nodeId}:pixel-drag:${Date.now()}`,
          );
        } else {
          editNode(
            nodeId,
            (n) => ({
              ...n,
              props: {
                ...n.props,
                'translate-x': `${origTx + dx}px`,
                'translate-y': `${origTy + dy}px`,
              },
            }),
            `${nodeId}:relative-drag:${Date.now()}`,
          );
        }
      };
      const onKey = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key === 'Escape') {
          cancelled = true;
          cleanup();
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('keydown', onKey, true);
    },
    [
      canvasTargetAt,
      editNode,
      effectiveRootNow,
      moveSelectionTo,
      previewMode,
      project.breakpoints,
      selectEffective,
      snapOn,
    ],
  );

  // Align/distribute + z-order for absolutely-positioned nodes (Req 25/27).
  // Geometry comes from the live canvas rects (content-px via frame scale);
  // the write-back adjusts anchor offsets (or top/left px) by the delta.
  const alignOp = useCallback(
    (op: string) => {
      const root = effectiveRootNow();
      const ids = effectiveSelectionNow().filter((id) => id !== root.id);
      if (ids.length === 0) return;
      // One frame per enabled breakpoint; non-active ones are inert. Measure
      // the active frame, never whichever happens to be first in the DOM.
      const canvasEl =
        document.querySelector<HTMLElement>('.viewport-canvas:not([inert])') ??
        document.querySelector<HTMLElement>('.viewport-canvas');
      const activeBp = sessionRef.current.activeBreakpointId
        ? project.breakpoints.find((bp) => bp.id === sessionRef.current.activeBreakpointId)
        : undefined;
      const scale = canvasEl && activeBp ? canvasEl.getBoundingClientRect().width / activeBp.width : 1;
      const rectOf = (id: string): DOMRect | null => {
        if (!canvasEl) return null;
        const el =
          canvasEl.querySelector<HTMLElement>(`[data-node-id="${id.replace(/["\\]/g, '\\$&')}"]`) ??
          [...canvasEl.querySelectorAll<HTMLElement>('[data-node-id]')].find((c) =>
            c.dataset.nodeId?.endsWith(`__${id}`),
          );
        return el ? el.getBoundingClientRect() : null;
      };
      const isPositioned = (id: string): boolean => {
        const node = findNode(root, id);
        if (!node) return false;
        // Effective props: a position/anchor set at the active breakpoint
        // still makes the node a valid align target.
        return isPositionedNode(
          node,
          resolveEffectiveProps(node, project.breakpoints, sessionRef.current.activeBreakpointId),
        );
      };

      if (op === 'bring-forward' || op === 'send-backward') {
        const id = ids[0];
        const parent = findParent(root, id);
        if (!parent) return;
        const siblings = parent.children.filter((sibling) => isPositioned(sibling.id));
        const index = siblings.findIndex((sibling) => sibling.id === id);
        const swapIndex = op === 'bring-forward' ? index + 1 : index - 1;
        if (index < 0 || swapIndex < 0 || swapIndex >= siblings.length) return;
        const zOf = (nodeId: string): number => {
          const value = findNode(root, nodeId)?.props['z-index'];
          return typeof value === 'number' ? value : 0;
        };
        const a = siblings[index];
        const b = siblings[swapIndex];
        const [nextA, nextB] = stackOrderSwap(
          zOf(a.id),
          zOf(b.id),
          op === 'bring-forward' ? 'forward' : 'backward',
        );
        let nextRoot = updateNode(root, a.id, (n) => ({ ...n, props: { ...n.props, 'z-index': nextA } }));
        nextRoot = updateNode(nextRoot, b.id, (n) => ({ ...n, props: { ...n.props, 'z-index': nextB } }));
        commitEffectiveRoot(nextRoot, ids);
        return;
      }

      const targets = ids.filter(isPositioned);
      if (targets.length === 0) {
        showMessage('Align/distribute apply to absolutely-positioned nodes — select one and set its anchor first.');
        return;
      }
      const parentOfFirst = targets[0] ? findParent(root, targets[0]) : undefined;
      const containerRect = parentOfFirst ? rectOf(parentOfFirst.id) : null;
      const canvasRect = canvasEl?.getBoundingClientRect() ?? null;
      const ref = containerRect ?? canvasRect;
      if (!ref || !canvasEl) {
        showMessage('No canvas frame is available to align against.');
        return;
      }
      const rects = new Map<string, DOMRect>();
      for (const id of targets) {
        const rect = rectOf(id);
        if (rect) rects.set(id, rect);
      }
      if (rects.size === 0) return;
      let box = ref;
      if (targets.length > 1) {
        const all = [...rects.values()];
        const left = Math.min(...all.map((r) => r.left));
        const top = Math.min(...all.map((r) => r.top));
        const right = Math.max(...all.map((r) => r.right));
        const bottom = Math.max(...all.map((r) => r.bottom));
        box = {
          left,
          top,
          right,
          bottom,
          width: right - left,
          height: bottom - top,
          x: left,
          y: top,
          toJSON: () => ({}),
        } as DOMRect;
      }
      const desired = (rect: DOMRect): { dx: number; dy: number } => {
        if (!op.startsWith('align-')) return { dx: 0, dy: 0 };
        const [vertical, horizontal] = op.slice('align-'.length).split('-') as [
          'top' | 'middle' | 'bottom',
          'left' | 'center' | 'right',
        ];
        const boxWidth = box.width ?? box.right - box.left;
        const boxHeight = box.height ?? box.bottom - box.top;
        const dx =
          horizontal === 'left'
            ? box.left - rect.left
            : horizontal === 'right'
              ? box.right - rect.right
              : box.left + boxWidth / 2 - (rect.left + rect.width / 2);
        const dy =
          vertical === 'top'
            ? box.top - rect.top
            : vertical === 'bottom'
              ? box.bottom - rect.bottom
              : box.top + boxHeight / 2 - (rect.top + rect.height / 2);
        return { dx: dx / scale, dy: dy / scale };
      };
      let nextRoot = root;
      const applyDelta = (id: string, dx: number, dy: number) => {
        if (dx === 0 && dy === 0) return;
        nextRoot = updateNode(nextRoot, id, (node) => {
          const patch = shiftPositionProps(node.props, dx, dy);
          return patch ? { ...node, props: { ...node.props, ...patch } } : node;
        });
      };
      if (op === 'distribute-h' || op === 'distribute-v') {
        if (rects.size < 3) {
          showMessage('Distribute needs at least three positioned nodes.');
          return;
        }
        const sorted = [...rects.entries()].sort((a, b) =>
          op === 'distribute-h' ? a[1].left - b[1].left : a[1].top - b[1].top,
        );
        const first = sorted[0];
        const last = sorted[sorted.length - 1];
        const centerOf = (r: DOMRect) => (op === 'distribute-h' ? r.left + r.width / 2 : r.top + r.height / 2);
        const span = centerOf(last[1]) - centerOf(first[1]);
        const step = span / (sorted.length - 1);
        sorted.forEach(([id, rect], i) => {
          const wanted = centerOf(first[1]) + step * i;
          const delta = (wanted - centerOf(rect)) / scale;
          applyDelta(id, op === 'distribute-h' ? delta : 0, op === 'distribute-v' ? delta : 0);
        });
      } else {
        for (const [id, rect] of rects) {
          const { dx, dy } = desired(rect);
          applyDelta(id, dx, dy);
        }
      }
      if (nextRoot !== root) commitEffectiveRoot(nextRoot, ids);
    },
    [commitEffectiveRoot, effectiveRootNow, effectiveSelectionNow, project.breakpoints, showMessage],
  );

  const handlePreviewNavigate = useCallback((action: NodeAction) => {
    if (action.pageId) {
      const current = sessionRef.current;
      if (current.history.present.project.pages.some((entry) => entry.id === action.pageId)) {
        setSession(setActivePage(current, action.pageId));
      }
      return;
    }
    if (action.url) {
      try {
        window.open(action.url, '_blank', 'noopener');
      } catch {
        // Popup blocked: preview navigation is a no-op in the editor.
      }
    }
  }, []);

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

  /** Where-used jump (SPEC-0007 S3): switch page / open subscene, select the
   * node, reveal it in the hierarchy (name search keeps ancestors visible). */
  const handleTokenJump = useCallback(
    (entry: TokenUsageEntry) => {
      const current = sessionRef.current;
      const switchingPage =
        entry.pageId !== undefined && entry.componentId === undefined && entry.pageId !== current.activePageId;
      if (entry.componentId) {
        openSubscene(entry.componentId);
      } else if (switchingPage) {
        setSession(setActivePage(current, entry.pageId as string));
      }
      const reveal = () => {
        select(entry.nodeId);
        setHierarchyQuery(entry.nodeName);
        setStatusMessage(
          `Jumped to ${entry.nodeName} on ${entry.pageName ?? entry.componentName ?? 'page'}`,
        );
        requestAnimationFrame(() => {
          const selector =
            typeof CSS !== 'undefined' && 'escape' in CSS ? CSS.escape(entry.nodeId) : entry.nodeId;
          document
            .querySelector(`[data-node-id="${selector}"]`)
            ?.scrollIntoView({ block: 'center', inline: 'nearest' });
        });
      };
      if (switchingPage) {
        requestAnimationFrame(() => requestAnimationFrame(reveal));
      } else {
        reveal();
      }
    },
    [openSubscene, select],
  );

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
      // A completed Insert-button drag suppresses the trailing click insert.
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return;
      }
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
        showMessage('Cannot detach: this instance’s component definition is missing.');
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
    (nodeId: string, size: ResizeCommit) => {
      editNode(
        nodeId,
        (node) => {
          if (node.component) {
            let next = node;
            if (size.width !== undefined) next = setInstanceOverride(next, 'width', size.width);
            if (size.height !== undefined) next = setInstanceOverride(next, 'height', size.height);
            // Instances expose width/height, not flex-basis: map the flex
            // amount back onto the axis the handle was dragged along.
            if (size.basis) next = setInstanceOverride(next, size.basis.axis, size.basis.value);
            return next;
          }
          const props = { ...node.props };
          if (size.width !== undefined) props.width = size.width;
          if (size.height !== undefined) props.height = size.height;
          if (size.basis) {
            props['flex-basis'] = size.basis.value;
            // A dragged flex size is explicit: stop shrink from squeezing it
            // back below the handle the user just placed.
            props['flex-shrink'] = 0;
          }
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
    setSettingsOpen(true);
  };

  /** Save: bound folder when present, else a project ZIP download (Q5). */
  const handleSave = async () => {
    try {
      const current = sessionRef.current.history.present;
      const { bundleFromSnapshot, projectToFiles } = await import('../core/projectFiles');
      const bundle = bundleFromSnapshot(current.project, current.pages, assetBytesRef.current);
      const files = projectToFiles(bundle);
      const key = keyFor(current.project, current.pages, assetBytesRef.current);
      const handle = folderHandleRef.current;
      if (handle) {
        const { ensureReadWritePermission, writeProjectFolder } = await import('../lib/project-fs');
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
        const { zipFiles } = await import('../lib/zip');
        downloadBytes(`${slugify(current.project.name)}.zip`, zipFiles(files));
      }
      setSavedKeyBoth(key);
    } catch (error) {
      showMessage(errorMessage(error, 'Could not save the project.'));
    }
  };

  const handleOpenFolder = async () => {
    try {
      const { pickProjectFolder, readProjectFolder } = await import('../lib/project-fs');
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
      const { filesToProject } = await import('../core/projectFiles');
      const bundle = filesToProject(files, { hashes: await hashesForFiles(files) });
      if (!confirmDiscard('Open that folder')) return;
      adoptBundle(bundle);
      bindFolder(picked, bundle.project.id);
    } catch (error) {
      showMessage(errorMessage(error, 'Could not open that folder.'));
    }
  };

  const handleLoad = async (file: File) => {
    try {
      const isZip = file.name.toLowerCase().endsWith('.zip') || file.type === 'application/zip';
      if (isZip) {
        const { unzipBytes } = await import('../lib/zip');
        const files = unzipBytes(new Uint8Array(await file.arrayBuffer()));
        const { filesToProject } = await import('../core/projectFiles');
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
      showMessage(errorMessage(error, 'Could not load that file.'));
    }
  };

  /** Export: the standalone static site as a ZIP (Q18); warnings don't block (Q17). */
  const handleExport = async () => {
    try {
      const current = sessionRef.current.history.present;
      const [{ exportSite }, { zipFiles }] = await Promise.all([
        import('../render/site'),
        import('../lib/zip'),
      ]);
      const { files, warnings } = exportSite(current.project, current.pages, assetBytesRef.current);
      downloadBytes(`${slugify(current.project.name)}-site.zip`, zipFiles(files));
      if (warnings.length > 0) {
        showMessage(`Site exported with warnings:\n${warnings.join('\n')}`);
      }
    } catch (error) {
      showMessage(errorMessage(error, 'Could not export the site.'));
    }
  };

  /** Print export (SPEC-0007 S6): one standalone HTML file; warnings are
   * non-blocking inline status, never alert (conflict register C2). */
  const handleExportPrint = async () => {
    try {
      const current = sessionRef.current.history.present;
      const active = getActivePage(sessionRef.current);
      const { exportPrintPage } = await import('../render/site');
      const { filename, html, warnings } = exportPrintPage(
        current.project,
        active,
        assetBytesRef.current,
      );
      downloadBytes(filename, new TextEncoder().encode(html));
      showMessage(
        warnings.length > 0
          ? `Print HTML exported (${filename}) with warnings:\n${warnings.join('\n')}`
          : `Print HTML exported: ${filename}`,
      );
    } catch (error) {
      showMessage(errorMessage(error, 'Could not export the print design.'));
    }
  };

  /**
   * Export to folder (SPEC-0006 R7): write the site tree into `dist-site/`
   * under a separately picked folder — never the bound project folder root,
   * and stale cleanup only touches managed outputs after explicit confirm.
   */
  const handleExportFolder = async () => {
    if (!supportsFileSystemAccess()) {
      showMessage('Export to folder needs the File System Access API (Chrome/Edge). Use the ZIP export instead.');
      return;
    }
    try {
      const current = sessionRef.current.history.present;
      const { exportSite } = await import('../render/site');
      const {
        ensureReadWritePermission,
        isManagedSiteOutput,
        listFileTreePaths,
        pickProjectFolder,
        pruneFileTree,
        writeFileTree,
      } = await import('../lib/project-fs');
      const { files, warnings } = exportSite(current.project, current.pages, assetBytesRef.current);
      const picked = await pickProjectFolder();
      if (!picked) return;
      if (!(await ensureReadWritePermission(picked))) {
        showMessage('Permission to write to that folder was not granted.');
        return;
      }
      const dist = await picked.getDirectoryHandle('dist-site', { create: true });
      const keep = new Set(Object.keys(files));
      let existing: string[] = [];
      try {
        existing = await listFileTreePaths(dist);
      } catch {
        existing = [];
      }
      const stale = existing.filter((path) => isManagedSiteOutput(path) && !keep.has(path));
      if (stale.length > 0) {
        const preview = stale.slice(0, 8).join('\n');
        const more = stale.length > 8 ? `\n…and ${stale.length - 8} more` : '';
        if (
          !window.confirm(
            `Export to ${picked.name}/dist-site?\n\n${stale.length} previously exported file${stale.length === 1 ? '' : 's'} will be removed:\n${preview}${more}`,
          )
        ) {
          return;
        }
      }
      await writeFileTree(dist, files);
      await pruneFileTree(dist, keep, isManagedSiteOutput);
      showMessage(
        warnings.length > 0
          ? `Site exported to ${picked.name}/dist-site with warnings:\n${warnings.join('\n')}`
          : `Site exported to ${picked.name}/dist-site (${keep.size} files).`,
      );
    } catch (error) {
      showMessage(errorMessage(error, 'Could not export to folder.'));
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
      showMessage(errorMessage(error, 'Could not import those assets.'));
    }
  };

  const handleDeleteAsset = (path: string) => {
    const current = sessionRef.current.history.present;
    const refs = collectAssetReferenceCounts(current.project, current.pages).get(path) ?? 0;
    if (refs > 0) {
      showMessage(`Cannot delete "${path}": it is still referenced ${refs} time${refs === 1 ? '' : 's'}. Remove those references first.`);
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

  const handleCollectionsChange = useCallback((collections: NonNullable<ProjectFile['collections']>) => {
    const current = sessionRef.current;
    const currentProject = current.history.present.project;
    const nextProject: ProjectFile =
      collections.length > 0 ? { ...currentProject, collections } : { ...currentProject, collections: undefined };
    setSession(applyToProject(current, () => nextProject));
  }, []);

  const handleCollectionTemplate = useCallback((collectionId: string) => {
    const current = sessionRef.current;
    const currentPage = getActivePage(current);
    const nextPage: PageFile = {
      ...currentPage,
      collectionTemplate: collectionId.trim() === '' ? undefined : { collectionId },
    };
    setSession(applyToActivePage(current, () => nextPage));
  }, []);

  const handleSlugChange = useCallback((slug: string): string | undefined => {
    const current = sessionRef.current;
    const currentPage = getActivePage(current);
    if (currentPage.kind === 'print') return 'Print designs do not have URLs.';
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
    (
      field: 'name' | 'baseUrl' | 'language' | 'favicon' | 'chromeHeader' | 'chromeFooter',
      value: string,
    ): string | undefined => {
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
      } else if (field === 'chromeHeader' || field === 'chromeFooter') {
        const chrome = { ...currentProject.chrome };
        const key = field === 'chromeHeader' ? 'headerId' : 'footerId';
        if (value.trim() === '') delete chrome[key];
        else chrome[key] = value;
        const withChrome = { ...currentProject };
        if (chrome.headerId || chrome.footerId) withChrome.chrome = chrome;
        else delete withChrome.chrome;
        nextProject = withChrome;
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

  const handleEditorMeta = useCallback((patch: { groups?: string[]; uniqueName?: boolean }) => {
    const current = sessionRef.current;
    const id = editingComponentId ? componentSelectionRef.current[0] : current.selection[0];
    if (!id) return;
    editNode(
      id,
      (n) => {
        const editor = { ...n.editor };
        if (patch.groups !== undefined) {
          if (patch.groups.length > 0) editor.groups = patch.groups;
          else delete editor.groups;
        }
        if (patch.uniqueName !== undefined) editor.uniqueName = patch.uniqueName;
        return { ...n, editor: Object.keys(editor).length > 0 ? editor : undefined };
      },
      `editor-meta:${id}`,
    );
  }, [editingComponentId, editNode]);

  const handleSelectGroup = (name: string) => {
    const group = pageGroups.find((g) => g.name === name);
    if (!group || group.nodeIds.length === 0) return;
    try {
      setSession(selectNodes(sessionRef.current, group.nodeIds));
    } catch {
      showMessage('Groups can only be selected on the page they belong to.');
    }
  };

  const handleRemoveAction = (sourceId: string, actionId: string) => {
    editNode(
      sourceId,
      (n) => ({ ...n, actions: (n.actions ?? []).filter((a) => a.id !== actionId) }),
      `action-remove:${actionId}`,
    );
  };

  const handleApplyStylePreset = useCallback(
    (presetId: string) => {
      const current = sessionRef.current;
      const preset = current.history.present.project.stylePresets?.find((p) => p.id === presetId);
      const nodeId = editingComponentId ? componentSelectionRef.current[0] : current.selection[0];
      if (!preset || !nodeId) return;
      editNode(
        nodeId,
        (n) => {
          if (n.type !== preset.elementType) return n;
          const stateProps = preset.stateProps
            ? (Object.fromEntries(
                Object.entries(preset.stateProps).map(([state, values]) => [
                  state,
                  { ...n.stateProps?.[state as keyof NonNullable<typeof n.stateProps>], ...values },
                ]),
              ) as NonNullable<typeof n.stateProps>)
            : n.stateProps;
          return {
            ...n,
            props: { ...n.props, ...preset.props },
            ...(stateProps ? { stateProps } : {}),
          };
        },
        `preset:${presetId}`,
      );
    },
    [editingComponentId, editNode],
  );

  const handleCreateStylePreset = useCallback((data: Omit<StylePreset, 'id'>) => {
    const current = sessionRef.current;
    setSession(
      applyToProject(current, (project) => ({
        ...project,
        stylePresets: [...(project.stylePresets ?? []), { ...data, id: uid() }],
      })),
    );
  }, []);

  const handleCreateChromePreset = (slot: 'header' | 'footer') => {
    const node = capturableNode;
    if (!node) {
      showMessage('Select a single plain node first, then create the chrome preset from it.');
      return;
    }
    const current = sessionRef.current;
    const def = createComponentDefFromNode(node, {
      name: slot === 'header' ? 'Site header' : 'Site footer',
    });
    setSession(
      applyToProject(current, (project) => {
        const withDef = upsertComponentDef(project, def);
        const key = slot === 'header' ? 'headerId' : 'footerId';
        return { ...withDef, chrome: { ...withDef.chrome, [key]: def.id } };
      }),
    );
    showMessage(`Created “${def.name}” and assigned it as the site ${slot}.`);
  };

  const handlePageChrome = useCallback((field: 'header' | 'footer', value: boolean) => {
    const current = sessionRef.current;
    const currentPage = getActivePage(current);
    const chrome = { ...currentPage.chrome };
    if (value) delete chrome[field];
    else chrome[field] = false;
    const nextChrome = chrome.header === undefined && chrome.footer === undefined ? undefined : chrome;
    setSession(applyToActivePage(current, () => ({ ...currentPage, chrome: nextChrome })));
  }, []);

  const handlePageNavField = useCallback((field: 'navLabel' | 'navHidden', value: string | boolean) => {
    const current = sessionRef.current;
    setSession(
      applyToProject(current, (project) => ({
        ...project,
        pages: project.pages.map((entry) => {
          if (entry.id !== current.activePageId) return entry;
          const next = { ...entry };
          if (field === 'navLabel') {
            if (typeof value === 'string' && value.trim() !== '') next.navLabel = value;
            else delete next.navLabel;
          } else if (value === true) {
            next.navHidden = true;
          } else {
            delete next.navHidden;
          }
          return next;
        }),
      })),
    );
  }, []);

  const handleAddPage = () => setNameDialog({ kind: 'page' });

  /** Returns an inline error instead of alerting; null means the page was added. */
  const createPageNamed = (name: string): string | null => {
    const slug = slugify(name);
    const current = sessionRef.current;
    if (getSnapshot(current).project.pages.some((entry) => entry.slug === slug)) {
      return `A page with slug "/${slug}" already exists.`;
    }
    if (slug === 'index' && getSnapshot(current).project.pages.some((entry) => entry.slug === '')) {
      return 'Slug "index" is reserved for the home page file (pages/index.json).';
    }
    const newPage = createPage({ name, slug, title: name });
    try {
      setSession(addPage(current, newPage));
      return null;
    } catch (error) {
      return errorMessage(error, 'Could not add that page.');
    }
  };

  const handleDeletePage = (pageId: string) => {
    const current = sessionRef.current;
    const snapshotNow = getSnapshot(current);
    const deleting = snapshotNow.pages[pageId];
    const webCount = snapshotNow.project.pages.filter((e) => snapshotNow.pages[e.id]?.kind !== 'print').length;
    if (deleting?.kind !== 'print' && webCount <= 1) {
      showMessage('A project needs at least one web page.');
      return;
    }
    if (snapshotNow.project.pages.length <= 1) {
      showMessage('A project needs at least one page.');
      return;
    }
    // PageList confirms in place before calling this; the delete is undoable.
    try {
      setSession(removePage(current, pageId));
    } catch (error) {
      showMessage(errorMessage(error, 'Could not delete that page.'));
    }
  };

  const handleAddPrint = (name: string, format: NonNullable<PageFile['printFormat']>) => {
    const current = sessionRef.current;
    const baseSlug = slugify(name) || 'print-design';
    const taken = new Set(getSnapshot(current).project.pages.map((entry) => entry.slug));
    let slug = baseSlug;
    let suffix = 2;
    while (taken.has(slug)) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }
    try {
      assertValidPrintFormat(format);
      const displayName = name.trim() || 'Untitled flyer';
      const newPage = createPage({
        name: displayName,
        slug,
        title: displayName,
        kind: 'print',
        printFormat: format,
      });
      setSession(addPage(current, newPage));
      setPrintDialog(null);
    } catch (error) {
      showMessage(errorMessage(error, 'Could not add that print design.'));
    }
  };

  const handleAnimationsChange = useCallback((animations: AnimationClip[]) => {
    const current = sessionRef.current;
    setSession(
      applyToActivePage(current, () => ({
        ...getActivePage(current),
        animations: animations.length > 0 ? animations : undefined,
      })),
    );
  }, []);

  const handleAnimSample = useCallback(
    (clip: AnimationClip | null, time: number) => animPreview.set(clip, time),
    [animPreview],
  );

  const handlePrintFormat = (format: NonNullable<PageFile['printFormat']>) => {
    const current = sessionRef.current;
    const currentPage = getActivePage(current);
    if (currentPage.kind !== 'print') return;
    try {
      assertValidPrintFormat(format);
    } catch (error) {
      showMessage(errorMessage(error, 'Invalid print format.'));
      return;
    }
    setSession(applyToActivePage(current, () => ({ ...currentPage, printFormat: format })));
    setPrintDialog(null);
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

  const createComponentFromSelection = useCallback(() => {
    if (!capturableNode) return;
    setNameDialog({ kind: 'component-from-selection' });
  }, [capturableNode]);

  const createBlankComponent = useCallback(() => {
    setNameDialog({ kind: 'component-blank' });
  }, []);

  const selectedInstanceDef =
    selectedNode?.component !== undefined
      ? findComponentDef(project, selectedNode.component.componentId)
      : undefined;

  // M6 derivations: grandfathered nesting warnings, inspector context.
  const violations = useMemo(() => {
    const map = new Map<string, string>();
    for (const violation of findConstraintViolations(effectiveRoot)) {
      if (!map.has(violation.nodeId)) map.set(violation.nodeId, violation.message);
    }
    return map;
  }, [effectiveRoot]);
  // Effective display/pointer state at the active scope (print pages ignore
  // breakpoints): drives hierarchy display:none + click-through chips (R12/R13).
  const scopeIds = useMemo(() => {
    const hidden = new Set<string>();
    const clickThrough = new Set<string>();
    const bpId = page.kind === 'print' ? null : session.activeBreakpointId;
    const walk = (node: SceneNode): void => {
      const effective = resolveEffectiveProps(node, project.breakpoints, bpId);
      const display = String(
        effective.display ?? resolveNodeDef(node.type).baseStyle?.display ?? '',
      );
      if (display === 'none') hidden.add(node.id);
      if (effective['pointer-events'] === 'none') clickThrough.add(node.id);
      for (const child of node.children) walk(child);
      if (node.component?.slots) {
        for (const slotChildren of Object.values(node.component.slots)) slotChildren.forEach(walk);
      }
    };
    walk(effectiveRoot);
    return { hidden, clickThrough };
  }, [effectiveRoot, page.kind, project.breakpoints, session.activeBreakpointId]);

  const selectedParent = selectedNode ? findParent(effectiveRoot, selectedNode.id) : undefined;
  const parentDisplay = selectedParent
    ? String(
        resolveEffectiveProps(
          selectedParent,
          snapshot.project.breakpoints,
          session.activeBreakpointId,
        ).display ??
          resolveNodeDef(selectedParent.type).baseStyle?.display ??
          '',
      )
    : '';
  const pageNodeOptions = useMemo(() => {
    const options: { id: string; name: string; label: string }[] = [];
    const walk = (node: SceneNode): void => {
      if (!isPseudoType(node.type)) {
        options.push({ id: node.id, name: node.name, label: resolveNodeDef(node.type).label });
      }
      for (const child of node.children) walk(child);
      if (node.component?.slots) {
        for (const slotChildren of Object.values(node.component.slots)) slotChildren.forEach(walk);
      }
    };
    walk(effectiveRoot);
    return options;
  }, [effectiveRoot]);

  const pageControlOptions = useMemo(() => {
    const options: { id: string; label: string }[] = [];
    const walk = (node: SceneNode): void => {
      const def = resolveNodeDef(node.type);
      if (def.tag === 'input' || def.tag === 'select' || def.tag === 'textarea') {
        const htmlId = node.props.id;
        if (typeof htmlId === 'string' && htmlId.trim() !== '') {
          options.push({ id: htmlId, label: `${def.label} · ${node.name}` });
        }
      }
      for (const child of node.children) walk(child);
      if (node.component?.slots) {
        for (const slotChildren of Object.values(node.component.slots)) slotChildren.forEach(walk);
      }
    };
    walk(effectiveRoot);
    return options;
  }, [effectiveRoot]);

  const collectionFieldOptions = useMemo(() => {
    const collectionId = page.collectionTemplate?.collectionId;
    if (!collectionId) return [];
    const collection = getCollection(project, collectionId);
    return (collection?.fields ?? []).map((f) => ({ id: f.id, label: `${f.label} (${f.type})` }));
  }, [page.collectionTemplate, project]);

  const pageGroups = useMemo(() => collectGroups(effectiveRoot), [effectiveRoot]);
  const uniqueCollisions = useMemo(() => uniqueNameCollisions(effectiveRoot), [effectiveRoot]);
  const connections = useMemo(
    () =>
      collectConnections(
        effectiveRoot,
        page.animations ?? [],
        new Map(project.pages.map((entry) => [entry.id, snapshot.pages[entry.id]?.name ?? entry.slug])),
      ),
    [effectiveRoot, page.animations, project.pages, snapshot.pages],
  );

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
        onExport={page.kind === 'print' ? handleExportPrint : handleExport}
        exportLabel={page.kind === 'print' ? 'Export print HTML' : undefined}
        exportTitle={
          page.kind === 'print'
            ? 'Download this print design as one standalone HTML file'
            : undefined
        }
        onExportFolder={page.kind === 'print' ? undefined : handleExportFolder}
        onSettings={() => setSettingsOpen(true)}
        folderName={folderName}
        fsaSupported={supportsFileSystemAccess()}
        dirty={dirty}
        draftFailed={draftFailed}
      />
      <Suspense fallback={null}>
        <UpdateToast />
      </Suspense>
      {statusMessage && (
        <div className="app-status" role="status">
          <span>{statusMessage}</span>
          <button type="button" aria-label="Dismiss message" onClick={() => setStatusMessage(null)}>
            ×
          </button>
        </div>
      )}

      <div
        className="app-body"
        style={
          {
            '--left-panel-width': `${leftPanelWidth}px`,
            '--right-panel-width': `${rightPanelWidth}px`,
          } as CSSProperties
        }
      >
        <aside className="panel panel-left">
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
            onToggleHidden={(id) =>
              editNode(
                id,
                (n) => ({ ...n, editor: { ...n.editor, hidden: !n.editor?.hidden } }),
                null,
              )
            }
            onMoveNodes={moveSelectionTo}
            onMoveOp={moveNodeOp}
            violations={violations}
            breakpointHiddenIds={scopeIds.hidden}
            clickThroughIds={scopeIds.clickThrough}
            externalDropTarget={dragGhost ? dropTarget : null}
            onNodeContextMenu={openNodeContextMenu}
            headerMenus={
              <Suspense
                fallback={
                  <span className="hierarchy-actions">
                    <button type="button" className="button ghost hierarchy-action" disabled aria-label="Add element or component">
                      +
                    </button>
                    <button type="button" className="button ghost hierarchy-action" disabled aria-label="Hierarchy options">
                      ⋯
                    </button>
                  </span>
                }
              >
              <HierarchyMenus
                openAddSignal={addMenuSignal}
                components={project.components}
                instanceCounts={instanceCounts}
                canCreateFromSelection={capturableNode !== null}
                onAddElement={addElement}
                onAddPreset={addPreset}
                onDragStartElement={(type, event) => handlePaletteDragStart(type, event)}
                onInsertComponent={handleInsertComponent}
                onExpandAll={expandAll}
                onCreateFromSelection={createComponentFromSelection}
                onCreateBlankComponent={createBlankComponent}
                onManageComponents={() => setComponentsOpen(true)}
                connections={connections}
                onJumpToNode={(id) => {
                  select(id);
                  setHierarchyQuery('');
                }}
                onRemoveAction={handleRemoveAction}
                groups={pageGroups}
                onSelectGroup={handleSelectGroup}
              />
              </Suspense>
            }
          />
          <PageList
            project={snapshot.project}
            pages={snapshot.pages}
            activePageId={session.activePageId}
            disabled={inSubscene}
            onSwitch={(id) => setSession(setActivePage(sessionRef.current, id))}
            onAdd={handleAddPage}
            onAddPrint={() => setPrintDialog({ mode: 'create' })}
            onDelete={handleDeletePage}
          />
        </aside>

        <PanelResizer side="left" width={leftPanelWidth} onResize={setLeftPanelWidth} />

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
            previewMode={previewMode}
            onTogglePreview={() => setPreviewMode((value) => !value)}
            onPreviewNavigate={handlePreviewNavigate}
            onCanvasNodePointerDown={handleCanvasNodePointerDown}
            onEditPrintFormat={() => setPrintDialog({ mode: 'edit' })}
            onExportPrint={handleExportPrint}
            animPreview={animPreview}
            dropTarget={dropTarget}
            snap={snapOn}
            onSnapChange={setSnapOn}
            onContentChange={setNodeContent}
            onRequestFieldEdit={requestFieldEdit}
            onNodeContextMenu={openNodeContextMenu}
          />
          <BottomDrawer
            tokenCount={project.tokens.reduce((count, group) => count + group.tokens.length, 0)}
            animationCount={(page.animations ?? []).length}
            assetCount={(project.assets ?? []).length}
            tokensAction={
              <button
                type="button"
                className="button ghost drawer-action"
                onClick={() => document.querySelector<HTMLButtonElement>('[data-create-token]')?.click()}
              >
                + New token
              </button>
            }
            assetsAction={
              <label className="button ghost page-add-button file-button">
                Import
                <input
                  type="file"
                  multiple
                  aria-label="Import asset files"
                  onChange={(event) => {
                    const files = [...(event.target.files ?? [])];
                    if (files.length > 0) void handleImportAssets(files);
                    event.target.value = '';
                  }}
                />
              </label>
            }
            tokens={
              <Suspense fallback={<p className="panel-hint">Loading tokens…</p>}>
                <TokenPanel
                  bare
                  groups={project.tokens}
                  onUpsert={handleUpsertToken}
                  onRemove={handleRemoveToken}
                  usages={tokenUsages}
                presets={project.stylePresets ?? []}
                presetUses={presetUses}
                selectedNode={selectedNode ?? null}
                onApplyPreset={handleApplyStylePreset}
                onCreatePreset={handleCreateStylePreset}
                  onJump={handleTokenJump}
                />
              </Suspense>
            }
            assets={
              <Suspense fallback={<p className="panel-hint">Loading assets…</p>}>
                <AssetsPanel
                  bare
                  assets={project.assets ?? []}
                  presentPaths={presentAssetPaths}
                  refCounts={assetRefCounts}
                  canApply={canApplyAsset}
                  onImport={(files) => void handleImportAssets(files)}
                  onApply={handleApplyAsset}
                  onDelete={handleDeleteAsset}
                />
              </Suspense>
            }
            animation={
              <Suspense fallback={<p className="panel-hint">Loading animation editor…</p>}>
                <AnimationPanel
                  page={page}
                  selectedNode={selectedNode ?? null}
                  onAnimationsChange={handleAnimationsChange}
                  onSample={handleAnimSample}
                  onSelectNode={select}
                />
              </Suspense>
            }
          />
        </main>

        <PanelResizer side="right" width={rightPanelWidth} onResize={setRightPanelWidth} />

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
            <Suspense fallback={<div className="inspector-empty-state"><p>Loading inspector…</p></div>}>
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
              onToggleAllowChildren={(allow) =>
                editNode(
                  selectedNode.id,
                  (n) =>
                    n.component?.allowChildren === allow || (!allow && n.component?.allowChildren === undefined)
                      ? n
                      : { ...n, component: { ...n.component!, allowChildren: allow || undefined } },
                  `${selectedNode.id}:allow-children`,
                )
              }
              onToggleHidden={() =>
                editNode(
                  selectedNode.id,
                  (n) => ({ ...n, editor: { ...n.editor, hidden: !n.editor?.hidden } }),
                  null,
                )
              }
            />
            </Suspense>
          ) : selectedNode ? (
            <Suspense fallback={<div className="inspector-empty-state"><p>Loading inspector…</p></div>}>
            <Inspector
              node={selectedNode}
              canDelete={selectedNode.id !== effectiveRoot.id}
              breakpoints={snapshot.project.breakpoints}
              activeBreakpointId={page.kind === 'print' ? null : session.activeBreakpointId}
              scopeNote={
                page.kind === 'print'
                  ? 'Print designs have one size — breakpoint overrides don’t apply.'
                  : undefined
              }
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
              onRemoveProperty={(property) =>
                editNode(
                  selectedNode.id,
                  (n) => {
                    if (!Object.hasOwn(n.props, property)) return n;
                    const props = { ...n.props };
                    delete props[property];
                    return { ...n, props };
                  },
                  `${selectedNode.id}:${property}:remove`,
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
              parentDisplay={parentDisplay}
              constraintWarning={violations.get(selectedNode.id)}
              onMove={selectedNode.id !== effectiveRoot.id ? (op) => moveNodeOp(selectedNode.id, op) : undefined}
              onTogglePseudo={(kind, enabled) => togglePseudo(selectedNode.id, kind, enabled)}
              onStateChange={(state, property, value) =>
                setNodeStateProp(selectedNode.id, state, property, value)
              }
              onActionsChange={(actions) => setNodeActions(selectedNode.id, actions)}
              onWrapInline={(type) =>
                editNode(
                  selectedNode.id,
                  (n) => {
                    const text = typeof n.props.text === 'string' ? n.props.text : '';
                    if (!text) return n;
                    const base = createNode(type);
                    const run = { ...base, props: { ...base.props, text } };
                    return { ...n, props: { ...n.props, text: '' }, children: [...n.children, run] };
                  },
                  `${selectedNode.id}:inline:${type}:${Date.now()}`,
                )
              }
              onUnwrapInline={() =>
                editNode(
                  selectedNode.id,
                  (n) => {
                    const runs = n.children.filter((child) => isInlineNodeType(child.type));
                    if (runs.length === 0) return n;
                    const text = [
                      typeof n.props.text === 'string' ? n.props.text : '',
                      ...runs.map((run) => (typeof run.props.text === 'string' ? run.props.text : '')),
                    ].join('');
                    return {
                      ...n,
                      props: { ...n.props, text },
                      children: n.children.filter((child) => !isInlineNodeType(child.type)),
                    };
                  },
                  `${selectedNode.id}:inline:unwrap:${Date.now()}`,
                )
              }
              pageNodes={pageNodeOptions}
              pages={project.pages
                .filter((entry) => snapshot.pages[entry.id]?.kind !== 'print')
                .map((entry) => ({
                id: entry.id,
                slug: entry.slug,
                name: snapshot.pages[entry.id]?.name ?? entry.slug ?? entry.id,
              }))}
              clips={page.animations?.map((clip) => ({ id: clip.id, name: clip.name }))}
              controlOptions={pageControlOptions}
              collectionFieldOptions={collectionFieldOptions}
              onEditorMeta={handleEditorMeta}
              uniqueNameCollisions={uniqueCollisions}
              onAlign={(op) => alignOp(op)}
              onToggleHidden={() =>
                editNode(
                  selectedNode.id,
                  (n) => ({ ...n, editor: { ...n.editor, hidden: !n.editor?.hidden } }),
                  null,
                )
              }
              focusProperty={
                focusProperty?.nodeId === selectedNode.id
                  ? { property: focusProperty.property, signal: focusProperty.signal }
                  : undefined
              }
              onArrange={(command) => arrangeNode(selectedNode.id, command)}
            />
            </Suspense>
          ) : (
            <div className="inspector-empty-state">
              <div className="empty-glyph">◇</div>
              <h2>Nothing selected</h2>
              <p>Pick a node in the hierarchy or click something in the preview.</p>
              <ul className="inspector-shortcuts">
                <li>
                  <kbd>+</kbd> in the hierarchy adds elements, presets and components
                </li>
                <li>
                  <kbd>Ctrl+G</kbd> groups the selection · <kbd>Ctrl+Z</kbd> undo
                </li>
                <li>
                  <kbd>Alt</kbd>-drag moves visually · <kbd>Space</kbd>-drag pans the canvas
                </li>
                <li>
                  The bottom drawer holds tokens, assets and the animation timeline
                </li>
              </ul>
            </div>
          )}
        </aside>
      </div>
      {dragGhost && (
        <div className="drag-ghost" style={{ left: dragGhost.x, top: dragGhost.y }} aria-hidden>
          {dragGhost.label}
        </div>
      )}
      {contextMenu && (
        <Suspense fallback={null}>
          <NodeContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            nodeName={findNode(effectiveRoot, contextMenu.nodeId)?.name ?? 'Element'}
            onCommand={(command) => arrangeNode(contextMenu.nodeId, command)}
            onClose={() => setContextMenu(null)}
          />
        </Suspense>
      )}
      {componentsOpen && (
        <div className="dialog-backdrop" onPointerDown={() => setComponentsOpen(false)}>
          <div
            ref={componentsDialogRef}
            className="settings-dialog components-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Manage components"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="settings-dialog-header">
              <h2>Components</h2>
              <button
                type="button"
                className="button ghost"
                aria-label="Close components"
                onClick={() => setComponentsOpen(false)}
              >
                ×
              </button>
            </div>
            <Suspense fallback={<p className="panel-hint">Loading components…</p>}>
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
            </Suspense>
          </div>
        </div>
      )}
      {settingsOpen && (
        <div className="dialog-backdrop" onPointerDown={() => setSettingsOpen(false)}>
          <div
            ref={settingsDialogRef}
            className="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Page and project settings"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="settings-dialog-header">
              <h2>Page &amp; site settings</h2>
              <button
                type="button"
                className="button ghost"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
              >
                ×
              </button>
            </div>
            <Suspense fallback={<p className="panel-hint">Loading settings…</p>}>
            <PageMetaPanel
              key={`${page.id}:${project.id}:${page.slug}:${project.settings.baseUrl ?? ''}`}
              page={page}
              project={project}
              onPageField={handlePageField}
              onSlugChange={handleSlugChange}
              onSettingsField={handleSettingsField}
              onEditPrintFormat={() => setPrintDialog({ mode: 'edit' })}
              onNavField={handlePageNavField}
              onCreateChromePreset={handleCreateChromePreset}
              onPageChrome={handlePageChrome}
              onCollectionsChange={handleCollectionsChange}
              onCollectionTemplate={handleCollectionTemplate}
            />
            </Suspense>
          </div>
        </div>
      )}
      {printDialog && (
      <Suspense fallback={null}>
      <NewPrintDialog
        open={printDialog !== null}
        initial={
          printDialog?.mode === 'edit' && page.kind === 'print' && page.printFormat
            ? { name: page.name, format: page.printFormat }
            : undefined
        }
        onSubmit={(name, format) => {
          if (printDialog?.mode === 'edit') handlePrintFormat(format);
          else handleAddPrint(name, format);
        }}
        onClose={() => setPrintDialog(null)}
      />
      </Suspense>
      )}
      {nameDialog && (
        <Suspense fallback={null}>
        <NameDialog
          title={nameDialog.kind === 'page' ? 'New page' : 'New component'}
          label={nameDialog.kind === 'page' ? 'Page name' : 'Component name'}
          initialValue={
            nameDialog.kind === 'component-from-selection'
              ? (capturableNode?.name ?? '')
              : nameDialog.kind === 'component-blank'
                ? 'Component'
                : ''
          }
          submitLabel={nameDialog.kind === 'page' ? 'Create page' : 'Create component'}
          onSubmit={(name) => {
            if (nameDialog.kind === 'page') return createPageNamed(name);
            if (nameDialog.kind === 'component-from-selection') handleCreateFromNode(name, []);
            else handleNewBlankComponent(name);
            return null;
          }}
          onClose={() => setNameDialog(null)}
        />
        </Suspense>
      )}
    </div>
  );
}
