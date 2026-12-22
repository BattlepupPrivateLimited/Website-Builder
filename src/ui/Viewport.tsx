import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { effectivePropsByNodeId, sortBreakpoints } from '../core/breakpoints';
import { expandComponentInstances, findComponentDef } from '../core/components';
import { composeChrome } from '../core/chrome';
import { findNode, uid } from '../core/document';
import { printFormatLabel } from '../core/project';
import { sampleClip, trackKeyframes } from '../core/animations';
import { findToken, formatPropertyValue, isTokenRef, tokenCssVarMap } from '../core/tokens';
import {
  INTERACTIVE_STATES,
  isPseudoType,
  type Breakpoint,
  type NodeAction,
  type PageFile,
  type PrintFormat,
  type ProjectFile,
  type PropertyValue,
  type SceneNode,
} from '../core/types';
import { naturalDisplay } from '../render/display';
import { pseudoStyleDeclarations, stateStyleDeclarations } from '../render/style';
import { NodeView, type SelectModifiers } from './NodeView';
import type { AnimPreviewStore } from './anim-preview';
import { NumberField } from './NumberField';
import { flexMainAxis, type ResizeAxis } from './resize';
import { resolveViewportStyles } from './viewport-units';
import { resolveNodeDef } from '../core/registry';
import type { DropZone } from '../core/document';

interface ViewportProps {
  project: ProjectFile;
  page: PageFile;
  selectedIds: string[];
  activeBreakpointId: string | null;
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  onActivateBreakpoint: (breakpointId: string | null) => void;
  /** Canvas zoom is owned here; resize deltas need it (SPEC-0002 Q20). */
  onResizeCommit?: (nodeId: string, size: ResizeCommit) => void;
  /** Whether width/height resizing applies to the current selection (Q20). */
  resizeAxes?: { width: boolean; height: boolean };
  /** Resolve local asset paths to canvas object URLs (M4 Q25). */
  assetUrlForPath?: (path: string) => string | undefined;
  /** Preview mode (M6 #44): actions fire, selection off. */
  previewMode?: boolean;
  onTogglePreview?: () => void;
  /** Navigate actions fired in preview (page switch / URL). */
  onPreviewNavigate?: (action: NodeAction) => void;
  /** Canvas body-drag start (M6 #39/#41). */
  onCanvasNodePointerDown?: (nodeId: string, event: ReactPointerEvent) => void;
  /** Live drop indicator for palette/hierarchy/canvas drags (M6 #39). */
  dropTarget?: { id: string; zone: DropZone } | null;
  /** Controlled snap state (M6 #36): App shares it with pixel drag. */
  snap?: boolean;
  onSnapChange?: (snap: boolean) => void;
  /** Commit inline content edits (double-click a text node). */
  onContentChange?: (nodeId: string, property: string, value: string) => void;
  /** Focus an inspector field after double-clicking a non-text node. */
  onRequestFieldEdit?: (nodeId: string, property: string) => void;
  /** Right-click on a canvas element (arrange menu). */
  onNodeContextMenu?: (nodeId: string, x: number, y: number) => void;
  /** Print designs: reopen the format dialog from the sheet header. */
  onEditPrintFormat?: () => void;
  /** Print designs: export the standalone print HTML from the sheet header. */
  onExportPrint?: () => void;
  /**
   * Animation scrub/playback pose (SPEC-0008 A4). A store rather than a prop
   * value: 60fps sampling re-renders only the canvas that subscribes to it.
   */
  animPreview?: AnimPreviewStore;
}

interface FrameProps {
  breakpoint: Breakpoint;
  project: ProjectFile;
  page: PageFile;
  tokenVars: Record<string, string>;
  isActive: boolean;
  selectedIds: string[];
  zoom: number;
  resizeAxes?: { width: boolean; height: boolean };
  assetUrlForPath?: ViewportProps['assetUrlForPath'];
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  onActivate: (id: string) => void;
  onResizeCommit?: ViewportProps['onResizeCommit'];
  previewMode: boolean;
  onPreviewNavigate?: ViewportProps['onPreviewNavigate'];
  onCanvasNodePointerDown?: ViewportProps['onCanvasNodePointerDown'];
  dropTarget?: ViewportProps['dropTarget'];
  showRulers: boolean;
  showGrid: boolean;
  snap: boolean;
  aspectRatio: number;
  /** Print sheet mode (SPEC-0007 S5): true-size clipped frame, base props. */
  printFormat?: PrintFormat;
  /** Header label override (print sheet summary). */
  headerLabel?: string;
  /** Resolution target; null = base only (print). Defaults to breakpoint.id. */
  targetBreakpointId?: string | null;
  onEditPrintFormat?: ViewportProps['onEditPrintFormat'];
  onExportPrint?: ViewportProps['onExportPrint'];
  externalStyleOverrides?: Map<string, Record<string, string>>;
  onContentChange?: ViewportProps['onContentChange'];
  onRequestFieldEdit?: ViewportProps['onRequestFieldEdit'];
  onNodeContextMenu?: ViewportProps['onNodeContextMenu'];
}

function escapeSelectorValue(value: string): string {
  return value.replace(/["\\]/g, (ch) => `\\${ch}`);
}

/**
 * Rendered element for a model node id. Expanded component instances render
 * under reminted ids, so fall back to matching by id suffix.
 */
function findRenderedNode(
  canvas: HTMLElement,
  id: string,
  instanceIds: ReadonlySet<string>,
): HTMLElement | undefined {
  return (
    canvas.querySelector<HTMLElement>(`[data-node-id="${escapeSelectorValue(id)}"]`) ??
    [...canvas.querySelectorAll<HTMLElement>('[data-node-id]')].find((el) =>
      el.dataset.nodeId ? resolveExpandedSelectId(el.dataset.nodeId, instanceIds) === id : false,
    )
  );
}

/** One resize commit: plain sizes plus the flex amount for main-axis drags. */
export interface ResizeCommit {
  width?: string;
  height?: string;
  /** Main-axis drag on a flex item: edit flex-basis instead of width/height. */
  basis?: { axis: ResizeAxis; value: string };
}

/** Default frame aspect by breakpoint width (Req 5): phone 9:16, tablet 4:3, desktop 16:9. */
export function defaultAspectForWidth(width: number): number {
  if (width <= 600) return 9 / 16;
  if (width <= 1024) return 4 / 3;
  return 16 / 9;
}

export function clampZoom(value: number): number {
  return Math.min(2, Math.max(0.25, Math.round(value * 100) / 100));
}

/** Instance node ids in a tree (slot children included). */
function collectInstanceIds(root: SceneNode): Set<string> {
  const ids = new Set<string>();
  const walk = (node: SceneNode): void => {
    if (node.component) ids.add(node.id);
    for (const child of node.children) walk(child);
    if (node.component?.slots) {
      for (const slotChildren of Object.values(node.component.slots)) {
        for (const child of slotChildren) walk(child);
      }
    }
  };
  walk(root);
  return ids;
}

/**
 * Map an expanded node id back to its instance (SPEC-0002 Q10): expansion
 * remints definition ids as `<id>__<instanceId>` (nested expansions stack),
 * so the segment after the last `__` names the outermost instance when it
 * matches a real instance id.
 */
export function resolveExpandedSelectId(expandedId: string, instanceIds: ReadonlySet<string>): string {
  if (instanceIds.has(expandedId)) return expandedId;
  const cut = expandedId.lastIndexOf('__');
  if (cut >= 0) {
    const suffix = expandedId.slice(cut + 2);
    if (instanceIds.has(suffix)) return suffix;
  }
  return expandedId;
}

/** Replace instances whose definition is missing with a visible placeholder. */
function replaceMissingInstances(root: SceneNode, project: ProjectFile): SceneNode {
  const walk = (node: SceneNode): SceneNode => {
    if (node.component && !findComponentDef(project, node.component.componentId)) {
      return {
        id: node.id,
        type: 'component',
        name: node.name,
        props: { text: `Missing component: ${node.component.componentId}` },
        children: [],
      };
    }
    const children = node.children.map(walk);
    const next: SceneNode = children.some((child, i) => child !== node.children[i])
      ? { ...node, children }
      : node;
    if (next.component?.slots) {
      const slots: Record<string, SceneNode[]> = {};
      let changed = false;
      for (const [name, slotChildren] of Object.entries(next.component.slots)) {
        slots[name] = slotChildren.map(walk);
        if (slots[name].some((child, i) => child !== slotChildren[i])) changed = true;
      }
      if (changed) return { ...next, component: { ...next.component, slots } };
    }
    return next;
  };
  return walk(root);
}

interface ResizeBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function snapSize(value: number, snap: boolean): number {
  const rounded = Math.max(0, Math.round(value));
  return snap ? Math.round(rounded / 8) * 8 : rounded;
}

/**
 * Pointer resize handles for the selected node (SPEC-0002 Q17/Q20):
 * right edge = width, bottom edge = height, corner = both. Pointer-only
 * enhancers (aria-hidden, not focusable) — the inspector Width/Height
 * fields are the full keyboard path. Preview is local state; commit fires
 * once on release. 8px snap-to-grid applies while snap is on (Req 6).
 */
function ResizeHandles({
  box,
  axes,
  zoom,
  snap,
  basisAxis,
  onPreview,
  onCommit,
}: {
  box: ResizeBox;
  axes: { width: boolean; height: boolean };
  zoom: number;
  snap: boolean;
  /** Axis that edits flex-basis (parent flex main axis), if any. */
  basisAxis: ResizeAxis | null;
  onPreview: (size: ResizeCommit | null) => void;
  onCommit: (size: ResizeCommit) => void;
}) {
  const drag = useRef<{
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    active: { width: boolean; height: boolean };
  } | null>(null);

  const begin = (event: ReactPointerEvent<HTMLDivElement>, active: { width: boolean; height: boolean }) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    // box is already in canvas-content pixels (measured rects are divided by
    // zoom where they are stored); only the pointer delta needs /zoom.
    drag.current = {
      startX: event.clientX,
      startY: event.clientY,
      startWidth: box.width,
      startHeight: box.height,
      active,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const sizeFrom = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return null;
    const size: ResizeCommit = {};
    for (const axis of ['width', 'height'] as const) {
      if (!current.active[axis]) continue;
      const value = `${snapSize(
        (axis === 'width' ? current.startWidth : current.startHeight) +
          (axis === 'width' ? event.clientX - current.startX : event.clientY - current.startY) / zoom,
        snap,
      )}px`;
      if (basisAxis === axis) size.basis = { axis, value };
      else size[axis] = value;
    }
    return size;
  };

  const end = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    // A plain click (no movement) must not push a no-op undo entry.
    const moved =
      current !== null &&
      (event.clientX !== current.startX || event.clientY !== current.startY);
    const size = moved ? sizeFrom(event) : null;
    drag.current = null;
    onPreview(null);
    if (size) onCommit(size);
  };

  const cancel = () => {
    drag.current = null;
    onPreview(null);
  };

  return (
    <div className="resize-handles" aria-hidden style={{ left: box.left, top: box.top, width: box.width, height: box.height }}>
      {axes.width && (
        <div
          className="resize-handle is-east"
          data-resize="width"
          onPointerDown={(event) => begin(event, { width: true, height: false })}
          onPointerMove={(event) => onPreview(sizeFrom(event))}
          onPointerUp={end}
          onPointerCancel={cancel}
        />
      )}
      {axes.height && (
        <div
          className="resize-handle is-south"
          data-resize="height"
          onPointerDown={(event) => begin(event, { width: false, height: true })}
          onPointerMove={(event) => onPreview(sizeFrom(event))}
          onPointerUp={end}
          onPointerCancel={cancel}
        />
      )}
      {axes.width && axes.height && (
        <div
          className="resize-handle is-south-east"
          data-resize="both"
          onPointerDown={(event) => begin(event, { width: true, height: true })}
          onPointerMove={(event) => onPreview(sizeFrom(event))}
          onPointerUp={end}
          onPointerCancel={cancel}
        />
      )}
    </div>
  );
}

/** Safe CSS declaration text for canvas pseudo/state styles. */
function safeDecls(decls: Record<string, string>): [string, string][] {
  return Object.entries(decls).filter(
    ([name, value]) =>
      /^-{0,2}[a-zA-Z_][a-zA-Z0-9_-]*$/.test(name) && !/[{}<>\n\r\\]/.test(value.replace(/\\"/g, '')),
  );
}

function renderDecls(decls: Record<string, string>): string {
  return safeDecls(decls)
    .map(([name, value]) => `${name}: ${value};`)
    .join(' ');
}

const RULERS_TICK = 100;

function RulerTicks({ length, vertical }: { length: number; vertical?: boolean }) {
  const ticks: number[] = [];
  for (let value = 0; value <= length; value += RULERS_TICK) ticks.push(value);
  return (
    <>
      {ticks.map((value) => (
        <span
          key={value}
          className="ruler-tick"
          style={vertical ? { top: value } : { left: value }}
        >
          {value}
        </span>
      ))}
    </>
  );
}

const BreakpointFrame = memo(function BreakpointFrame({
  breakpoint,
  project,
  page,
  tokenVars,
  isActive,
  selectedIds,
  zoom,
  resizeAxes,
  assetUrlForPath,
  onSelect,
  onActivate,
  onResizeCommit,
  previewMode,
  onPreviewNavigate,
  onCanvasNodePointerDown,
  dropTarget,
  showRulers,
  showGrid,
  snap,
  aspectRatio,
  onContentChange,
  onRequestFieldEdit,
  onNodeContextMenu,
  printFormat,
  headerLabel,
  targetBreakpointId: targetBreakpointIdProp,
  onEditPrintFormat,
  onExportPrint,
  externalStyleOverrides,
}: FrameProps) {
  const isPrint = printFormat !== undefined;
  const resolvedTarget = targetBreakpointIdProp !== undefined ? targetBreakpointIdProp : breakpoint.id;
  const instanceIdsRaw = useMemo(() => collectInstanceIds(page.root), [page.root]);
  // Keep the set's identity when its contents did not change: resolveSelectId
  // is a NodeView prop, and a fresh function per keystroke defeats memoization.
  const instanceIdsRef = useRef(instanceIdsRaw);
  if (
    instanceIdsRaw.size !== instanceIdsRef.current.size ||
    [...instanceIdsRaw].some((id) => !instanceIdsRef.current.has(id))
  ) {
    instanceIdsRef.current = instanceIdsRaw;
  }
  const instanceIds = instanceIdsRef.current;

  const expandedRoot = useMemo(() => {
    try {
      const { root: composedRoot } = composeChrome(project, page, page.root, uid);
      return expandComponentInstances(composedRoot, project.components, project.breakpoints, resolvedTarget);
    } catch {
      // Unknown component / contract violation: show what renders and mark
      // the rest instead of blanking the canvas.
      return replaceMissingInstances(page.root, project);
    }
  }, [page.root, project, resolvedTarget]);

  const effectivePropsById = useMemo(
    () => effectivePropsByNodeId(expandedRoot, project.breakpoints, resolvedTarget),
    [expandedRoot, project.breakpoints, resolvedTarget],
  );
  // Stable lookup for the memoized NodeView tree: the map itself is rebuilt
  // per edit, but the function identity must not be, or every node re-renders.
  const effectivePropsRef = useRef(effectivePropsById);
  effectivePropsRef.current = effectivePropsById;
  const effectivePropsFor = useCallback(
    (target: SceneNode) => effectivePropsRef.current.get(target.id) ?? target.props,
    [],
  );

  const resolveSelectId = useMemo(
    () => (id: string) => resolveExpandedSelectId(id, instanceIds),
    [instanceIds],
  );

  const frameHeight = Math.round(breakpoint.width / aspectRatio);
  /** The frame stands in for the browser viewport when resolving vh/vw. */
  const viewportSize = useMemo(
    () => ({ width: breakpoint.width, height: frameHeight }),
    [breakpoint.width, frameHeight],
  );
  const frameStyle = { width: breakpoint.width, height: frameHeight, ...tokenVars } as CSSProperties;
  const canvasRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<ResizeBox | null>(null);
  const [preview, setPreview] = useState<ResizeCommit | null>(null);
  /** Selection outlines drawn as an overlay above all canvas content. */
  const [selectionBoxes, setSelectionBoxes] = useState<
    { id: string; left: number; top: number; width: number; height: number }[]
  >([]);
  /** Main-axis of a flex parent: the handle there edits flex-basis. */
  const [basisAxis, setBasisAxis] = useState<ResizeAxis | null>(null);
  /** Bumped when the canvas box changes size (panel drag, window resize) so
   *  overlay geometry is re-measured instead of drifting. */
  const [layoutTick, setLayoutTick] = useState(0);
  /** Carousel index per rendered track element (Preview parity, M7.6). */
  const carouselIndexRef = useRef(new Map<HTMLElement, number>());
  /** Print: content exceeds the clipped sheet (SPEC-0007 R7 overflow chip). */
  const [sheetOverflow, setSheetOverflow] = useState(false);
  useEffect(() => {
    if (!isPrint) {
      setSheetOverflow(false);
      return undefined;
    }
    const el = canvasRef.current;
    if (!el) return undefined;
    const check = () => {
      setSheetOverflow(el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
    };
    const raf = requestAnimationFrame(check);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    observer?.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [isPrint, expandedRoot, frameHeight, previewMode]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let raf = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setLayoutTick((tick) => tick + 1));
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  // Re-measure overlays only when the rendered content actually changed: a
  // name/prop edit that leaves the canvas DOM alone must not force a layout.
  const frameContentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = frameContentRef.current;
    if (!el || typeof MutationObserver === 'undefined') return undefined;
    const observer = new MutationObserver((records) => {
      // Ignore our own overlays (outlines, handles) living in the same box;
      // only real canvas content changes need a re-measure.
      const touchesContent = records.some((record) => {
        const target = record.target;
        const element = target instanceof Element ? target : target.parentElement;
        if (element?.closest('[data-node-id]') != null) return true;
        return [...record.addedNodes, ...record.removedNodes].some(
          (changed) => changed instanceof Element && changed.closest('[data-node-id]') != null,
        );
      });
      if (touchesContent) setLayoutTick((tick) => tick + 1);
    });
    observer.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
    return () => observer.disconnect();
  }, []);


  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const showHandles =
    !previewMode &&
    isActive &&
    selectedId !== null &&
    resizeAxes !== undefined &&
    (resizeAxes.width || resizeAxes.height);

  // Canvas <style> for ::before/::after and interactive states (M6 #42):
  // inline styles cannot express pseudo rules, so they live here keyed by
  // data-node-id, mirroring the exported stylesheet.
  const canvasCss = useMemo(() => {
    const lines: string[] = [];
    const walk = (node: SceneNode): void => {
      if (isPseudoType(node.type)) return;
      const def = resolveNodeDef(node.type);
      const selectorBase = `[data-node-id="${escapeSelectorValue(node.id)}"]`;
      for (const state of INTERACTIVE_STATES) {
        const decls = resolveViewportStyles(stateStyleDeclarations(def, node, state), viewportSize);
        const body = renderDecls(decls);
        if (body) lines.push(`${selectorBase}:${state} { ${body} }`);
      }
      for (const child of node.children) {
        if (!isPseudoType(child.type)) continue;
        const props = effectivePropsById.get(child.id) ?? child.props;
        const body = renderDecls(resolveViewportStyles(pseudoStyleDeclarations(child, props), viewportSize));
        if (body) {
          lines.push(`${selectorBase}::${child.type === 'pseudo-before' ? 'before' : 'after'} { ${body} }`);
        }
      }
      for (const child of node.children) walk(child);
    };
    walk(expandedRoot);
    return lines.join('\n');
  }, [expandedRoot, effectivePropsById, viewportSize.width, viewportSize.height]);

  // Locate the selected node's rendered element (expanded instances render
  // under reminted ids) and position handles in canvas content coordinates.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !showHandles || !selectedId) {
      setBox(null);
      return;
    }
    const target = findRenderedNode(canvas, selectedId, instanceIds);
    if (!target) {
      setBox(null);
      setBasisAxis(null);
      return;
    }
    const parentStyle = target.parentElement ? window.getComputedStyle(target.parentElement) : null;
    setBasisAxis(
      parentStyle ? flexMainAxis(parentStyle.display, parentStyle.flexDirection) : null,
    );
    const targetRect = target.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const next = {
      left: (targetRect.left - canvasRect.left) / zoom + canvas.scrollLeft,
      top: (targetRect.top - canvasRect.top) / zoom + canvas.scrollTop,
      width: targetRect.width / zoom,
      height: targetRect.height / zoom,
    };
    // Same geometry -> keep the previous object so React skips a render pass.
    setBox((prev) =>
      prev &&
      prev.left === next.left &&
      prev.top === next.top &&
      prev.width === next.width &&
      prev.height === next.height
        ? prev
        : next,
    );
    // No expandedRoot dependency: overlay geometry is re-measured from the
    // canvas mutations (and size changes) that can actually move it.
  }, [showHandles, selectedId, instanceIds, zoom, preview, layoutTick]);

  // Selection outline overlay: one absolutely-positioned box per selected
  // node, painted above canvas content so overlapping children or authored
  // stacking contexts can never cover it.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    // Only the active frame is measured: the others are inert previews, so
    // their outlines cost a layout read per keystroke without being editable.
    if (!canvas || !isActive || previewMode || selectedIds.length === 0) {
      setSelectionBoxes([]);
      return;
    }
    const canvasRect = canvas.getBoundingClientRect();
    const boxes: typeof selectionBoxes = [];
    for (const id of selectedIds) {
      const target = findRenderedNode(canvas, id, instanceIds);
      if (!target) continue;
      const rect = target.getBoundingClientRect();
      boxes.push({
        id,
        left: (rect.left - canvasRect.left) / zoom + canvas.scrollLeft,
        top: (rect.top - canvasRect.top) / zoom + canvas.scrollTop,
        width: rect.width / zoom,
        height: rect.height / zoom,
      });
    }
    setSelectionBoxes((prev) => {
      const same =
        prev.length === boxes.length &&
        prev.every((entry, index) => {
          const next = boxes[index];
          return (
            entry.id === next.id &&
            entry.left === next.left &&
            entry.top === next.top &&
            entry.width === next.width &&
            entry.height === next.height
          );
        });
      return same ? prev : boxes;
    });
    // selectionBoxes is intentionally not a dependency: it is the output here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIds, instanceIds, zoom, previewMode, preview, layoutTick, isActive]);

  const resizeOverrides = useMemo(() => {
    if (!preview || !box || !selectedId) return undefined;
    const canvas = canvasRef.current;
    const target = canvas ? findRenderedNode(canvas, selectedId, instanceIds) : undefined;
    if (!target?.dataset.nodeId) return undefined;
    const override: Record<string, string> = {};
    if (preview.width) override.width = preview.width;
    if (preview.height) override.height = preview.height;
    if (preview.basis) {
      override['flex-basis'] = preview.basis.value;
      // Match the committed props: the previewed size must not shrink.
      override['flex-shrink'] = '0';
    }
    return new Map([[target.dataset.nodeId, override]]);
  }, [preview, box, selectedId, instanceIds]);

  // External (animation) overrides compose under the live resize preview.
  const styleOverrides = useMemo(() => {
    if (!externalStyleOverrides && !resizeOverrides) return undefined;
    const merged = new Map(externalStyleOverrides);
    if (resizeOverrides) {
      for (const [key, value] of resizeOverrides) merged.set(key, { ...merged.get(key), ...value });
    }
    return merged;
  }, [externalStyleOverrides, resizeOverrides]);

  // Typed link destinations (SPEC-0006 R1): preview clicks on links with a
  // page destination switch pages through the same navigate path as actions.
  const previewLinkPage = useCallback(
    (pageId: string) => {
      onPreviewNavigate?.({ id: `preview-link-${pageId}`, trigger: 'click', kind: 'navigate', pageId });
    },
    [onPreviewNavigate],
  );

  const performAction = (action: NodeAction) => {
    if (
      action.kind === 'carousel-prev' ||
      action.kind === 'carousel-next' ||
      action.kind === 'carousel-go-to'
    ) {
      const canvas = canvasRef.current;
      if (!canvas || !action.targetId) return;
      const trackEl = findRenderedNode(canvas, action.targetId, instanceIds);
      if (!trackEl || trackEl.children.length === 0) return;
      const count = trackEl.children.length;
      const trackNode = findNode(page.root, action.targetId);
      const loop = trackNode?.props['carousel-loop'] === true;
      let idx = carouselIndexRef.current.get(trackEl) ?? 0;
      if (action.kind === 'carousel-next') idx = idx + 1 >= count ? (loop ? 0 : count - 1) : idx + 1;
      else if (action.kind === 'carousel-prev') idx = idx - 1 < 0 ? (loop ? count - 1 : 0) : idx - 1;
      else idx = Math.min(count - 1, Math.max(0, action.index ?? 0));
      carouselIndexRef.current.set(trackEl, idx);
      const step =
        count > 1
          ? (trackEl.children[1] as HTMLElement).offsetLeft - (trackEl.children[0] as HTMLElement).offsetLeft
          : trackEl.clientWidth;
      trackEl.style.transition = 'transform 300ms ease';
      trackEl.style.transform = `translateX(${-idx * step}px)`;
      trackEl.parentElement?.querySelectorAll('[data-carousel-index]').forEach((dotEl) => {
        const dotIndex = Number(dotEl.getAttribute('data-carousel-index'));
        if (dotIndex === idx) dotEl.setAttribute('aria-current', 'true');
        else dotEl.removeAttribute('aria-current');
        (dotEl as HTMLElement).style.outline = dotIndex === idx ? '2px solid currentColor' : '';
      });
      return;
    }
    if (action.kind === 'play-animation') {
      // Preview parity (SPEC-0008 A6): WAAPI playback on the canvas elements.
      const clip = page.animations?.find((c) => c.id === action.targetId);
      const canvas = canvasRef.current;
      if (!clip || !canvas) return;
      for (const track of clip.tracks) {
        const el = findRenderedNode(canvas, track.nodeId, instanceIds);
        if (!el || typeof el.animate !== 'function') continue;
        const node = findNode(page.root, track.nodeId);
        const cssName = node
          ? resolveNodeDef(node.type).properties.find((p) => p.name === track.property)?.css
          : undefined;
        if (!cssName) continue;
        el.animate(trackKeyframes(track, cssName, clip.duration), {
          duration: clip.duration * 1000,
          iterations: clip.loop ? Infinity : 1,
        });
      }
      return;
    }
    if (action.kind === 'navigate') {
      onPreviewNavigate?.(action);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || !action.targetId) return;
    const targetModel = findNode(page.root, action.targetId);
    const el =
      canvas.querySelector<HTMLElement>(`[data-node-id="${escapeSelectorValue(action.targetId)}"]`) ??
      [...canvas.querySelectorAll<HTMLElement>('[data-node-id]')].find((candidate) =>
        candidate.dataset.nodeId?.endsWith(`__${action.targetId}`),
      );
    if (!el) return;
    if (action.kind === 'show') {
      el.style.display = targetModel ? naturalDisplay(targetModel) : '';
    } else if (action.kind === 'hide') {
      el.style.display = 'none';
    } else if (action.kind === 'toggle') {
      el.style.display =
        window.getComputedStyle(el).display === 'none'
          ? targetModel
            ? naturalDisplay(targetModel)
            : ''
          : 'none';
    } else if (action.kind === 'scroll-to') {
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const fireActions = (nodeId: string, trigger: NodeAction['trigger']) => {
    const source = findNode(page.root, nodeId);
    for (const action of source?.actions ?? []) {
      if (action.trigger === trigger) performAction(action);
    }
  };
  // NodeView is memoized, so its callbacks must keep their identity across
  // edits; the ref always points at the latest closure.
  const fireActionsRef = useRef(fireActions);
  fireActionsRef.current = fireActions;
  const handlePreviewEvent = useCallback(
    (id: string, trigger: NodeAction['trigger']) => fireActionsRef.current(id, trigger),
    [],
  );

  // Load-triggered actions fire when entering preview on the active frame.
  useEffect(() => {
    if (!previewMode || !isActive) return;
    const walk = (node: SceneNode): void => {
      for (const action of node.actions ?? []) {
        if (action.trigger === 'load') performAction(action);
      }
      for (const child of node.children) walk(child);
      if (node.component?.slots) {
        for (const slotChildren of Object.values(node.component.slots)) slotChildren.forEach(walk);
      }
    };
    walk(page.root);
    // Run once per preview entry for this root.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewMode, isActive, page.root]);

  return (
    <section
      className="breakpoint-frame"
      aria-label={isPrint ? (headerLabel ?? 'Print sheet') : `${breakpoint.name}, ${breakpoint.width}px`}
    >
      {isPrint ? (
        <div className={`breakpoint-frame-header is-print${isActive ? ' is-active' : ''}`}>
          <span className="page-row-badge print-badge">PRINT</span>
          <span className="print-header-label">{headerLabel ?? 'Print sheet'}</span>
          {sheetOverflow && (
            <span className="frame-overflow-chip" role="status">
              ⚠ Content overflows sheet
            </span>
          )}
          <span className="breakpoint-frame-spacer" />
          {onEditPrintFormat && (
            <button type="button" className="button ghost print-edit-button" onClick={onEditPrintFormat}>
              Edit format…
            </button>
          )}
          {onExportPrint && (
            <button type="button" className="button ghost print-edit-button" onClick={onExportPrint}>
              Export print HTML
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          className={`breakpoint-frame-header${isActive ? ' is-active' : ''}`}
          aria-current={isActive || undefined}
          onClick={() => onActivate(breakpoint.id)}
        >
          <span>{breakpoint.name}</span>
          <span className="breakpoint-frame-width">{breakpoint.width}px</span>
        </button>
      )}
      {/*
        Non-active frames are inert previews: their (real but duplicated)
        controls stay out of the tab order and assistive tree. Clicking the
        frame header activates the breakpoint and makes the frame live.
      */}
      <div className="frame-with-rulers">
        {showRulers && isActive && (
          <div className="ruler ruler-left" style={{ height: frameHeight }} aria-hidden>
            <RulerTicks length={frameHeight} vertical />
          </div>
        )}
        <div>
          {showRulers && isActive && (
            <div className="ruler ruler-top" style={{ width: breakpoint.width }} aria-hidden>
              <RulerTicks length={breakpoint.width} />
            </div>
          )}
          <div
            ref={canvasRef}
            className={`viewport-canvas ${previewMode ? 'is-preview' : 'is-edit'}${isPrint ? ' is-print' : ''}`}
            data-canvas-root-id={page.root.id}
            style={frameStyle}
            inert={!isActive}
            aria-hidden={!isActive || undefined}
            onClick={(event) => {
              if (previewMode) return;
              onSelect(page.root.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
            }}
          >
            {canvasCss && <style>{canvasCss}</style>}
            <div className="frame-content" ref={frameContentRef}>
              {showGrid && <div className="grid-overlay" aria-hidden />}
              <NodeView
                node={expandedRoot}
                selectedIds={selectedIds}
                onSelect={onSelect}
                effectiveProps={effectivePropsFor(expandedRoot)}
                effectivePropsFor={effectivePropsFor}
                viewportSize={viewportSize}
                resolveSelectId={resolveSelectId}
                styleOverrides={styleOverrides}
                assetUrlForPath={assetUrlForPath}
                previewMode={previewMode}
                onPreviewEvent={handlePreviewEvent}
                onPreviewLinkPage={previewLinkPage}
                onNodePointerDown={onCanvasNodePointerDown}
                dropTarget={dropTarget}
                onContentChange={onContentChange}
                onRequestFieldEdit={onRequestFieldEdit}
                onNodeContextMenu={onNodeContextMenu}
              />
              {isPrint && printFormat && printFormat.marginMm > 0 && (
                <div
                  className="print-safe-area"
                  aria-hidden
                  style={{ inset: `${(printFormat.marginMm * 96) / 25.4}px` }}
                />
              )}
              {!printFormat && page.root.children.length === 0 && !previewMode && (
                <div className="canvas-empty-hint" aria-hidden>
                  Empty page — use + in the hierarchy to add elements
                </div>
              )}
              {selectionBoxes.map((selectionBox) => (
                <div
                  key={selectionBox.id}
                  className="selection-outline"
                  aria-hidden
                  style={{
                    left: selectionBox.left,
                    top: selectionBox.top,
                    width: selectionBox.width,
                    height: selectionBox.height,
                  }}
                />
              ))}
              {showHandles && box && resizeAxes && selectedId && (
                <ResizeHandles
                  box={box}
                  axes={resizeAxes}
                  zoom={zoom}
                  snap={snap}
                  basisAxis={basisAxis}
                  onPreview={setPreview}
                  onCommit={(size) => onResizeCommit?.(selectedId, size)}
                />
              )}
            </div>
            {!previewMode && !isPrint && (
              <div className="viewport-outline" aria-hidden style={{ height: frameHeight }} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
});

type AspectChoice = 'auto' | '16:9' | '4:3' | '1:1' | '9:16' | 'custom';

// Stable fallbacks so the subscription hooks are unconditional.
const NO_ANIM_SAMPLE = () => null;
const NO_ANIM_SUBSCRIBE = () => () => {};

/**
 * Side-by-side breakpoint canvas: one frame per enabled breakpoint at its
 * real width, ascending, each rendered with that breakpoint's cascaded
 * props and component instances expanded for that breakpoint (SPEC-0002).
 * Project tokens are scoped as custom properties on each frame (not a
 * global `:root` block), so they cannot collide with or leak into editor
 * chrome styles. Selection is shared across frames.
 *
 * M6 viewport: Space/middle-drag pan from anywhere, Ctrl+wheel
 * zoom-to-cursor, aspect-preset frame heights (content scrolls inside
 * the frame), toggleable rulers/grid/snap, and Preview mode.
 */
export function Viewport({
  project,
  page,
  selectedIds,
  activeBreakpointId,
  onSelect,
  onActivateBreakpoint,
  onResizeCommit,
  resizeAxes,
  assetUrlForPath,
  previewMode = false,
  onTogglePreview,
  onPreviewNavigate,
  onCanvasNodePointerDown,
  dropTarget,
  snap: snapProp,
  onSnapChange,
  onContentChange,
  onRequestFieldEdit,
  onNodeContextMenu,
  onEditPrintFormat,
  onExportPrint,
  animPreview,
}: ViewportProps) {
  const enabled = sortBreakpoints(project.breakpoints).filter((bp) => bp.enabled);
  // Print designs render one true-size sheet at base resolution (SPEC-0007 S5).
  const printFormat = page.kind === 'print' ? page.printFormat : undefined;
  const printBreakpoint: Breakpoint | null = printFormat
    ? {
        id: '__print__',
        name: 'Print',
        width: Math.round((printFormat.widthMm * 96) / 25.4),
        enabled: true,
      }
    : null;
  const tokenVars = useMemo(() => tokenCssVarMap(project.tokens), [project.tokens]);

  // Animation scrub/playback pose (SPEC-0008 A4): subscribe to the external
  // store so per-frame sampling re-renders this canvas only, not the editor.
  const animSample = useSyncExternalStore(
    animPreview?.subscribe ?? NO_ANIM_SUBSCRIBE,
    animPreview?.get ?? NO_ANIM_SAMPLE,
    NO_ANIM_SAMPLE,
  );
  const animOverrides = useMemo(() => {
    if (!animSample) return undefined;
    const { clip, time } = animSample;
    const resolve = (value: PropertyValue): PropertyValue =>
      isTokenRef(value) ? (findToken(project.tokens, value.token)?.value ?? value) : value;
    const out = new Map<string, Record<string, string>>();
    for (const nodeId of new Set(clip.tracks.map((track) => track.nodeId))) {
      const node = findNode(page.root, nodeId);
      if (!node) continue;
      const sampled = sampleClip(clip, nodeId, time, resolve);
      const def = resolveNodeDef(node.type);
      const decls: Record<string, string> = {};
      for (const [property, value] of Object.entries(sampled)) {
        const cssName = def.properties.find((p) => p.name === property)?.css;
        if (cssName) decls[cssName] = formatPropertyValue(value);
      }
      if (Object.keys(decls).length > 0) out.set(nodeId, decls);
    }
    return out.size > 0 ? out : undefined;
  }, [animSample, page.root, project.tokens]);

  const [zoom, setZoom] = useState(1);
  const [panning, setPanning] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const [showRulers, setShowRulers] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [snapInternal, setSnapInternal] = useState(true);
  const snap = snapProp ?? snapInternal;
  const setSnap = (updater: (value: boolean) => boolean) => {
    const next = updater(snap);
    setSnapInternal(next);
    onSnapChange?.(next);
  };
  const [aspect, setAspect] = useState<AspectChoice>('auto');
  const [customW, setCustomW] = useState(16);
  const [customH, setCustomH] = useState(9);
  const panStart = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const setZoomClamped = (next: number) => {
    const clamped = clampZoom(next);
    zoomRef.current = clamped;
    setZoom(clamped);
  };

  // Large-margin canvas (post-M6): start scrolled into the strip padding so
  // the first frame sits inset in view with pan room on every side (bounded
  // margin, not infinite canvas). Runs once when frames first appear.
  const initialScrollDone = useRef(false);
  useEffect(() => {
    if (initialScrollDone.current || enabled.length === 0) return;
    const el = viewportRef.current;
    if (!el) return;
    el.scrollLeft = 320;
    el.scrollTop = 480;
    initialScrollDone.current = true;
  }, [enabled.length]);

  const ratioFor = (width: number): number => {
    switch (aspect) {
      case '16:9':
        return 16 / 9;
      case '4:3':
        return 4 / 3;
      case '1:1':
        return 1;
      case '9:16':
        return 9 / 16;
      case 'custom':
        return customW > 0 && customH > 0 ? customW / customH : 16 / 9;
      default:
        return defaultAspectForWidth(width);
    }
  };

  // Space tracking for Space+drag pan (session-only).
  useEffect(() => {
    const isFormTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return !el || el.closest?.('input, textarea, select, button, a, [contenteditable="true"]') !== null || el instanceof HTMLInputElement;
    };
    const down = (event: KeyboardEvent) => {
      if (event.key !== ' ' && event.code !== 'Space') return;
      if (isFormTarget(event.target)) return;
      // Space is a pan modifier here, not page scroll.
      event.preventDefault();
      setSpaceDown(true);
    };
    const up = (event: KeyboardEvent) => {
      if (event.key === ' ' || event.code === 'Space') setSpaceDown(false);
    };
    // Losing focus mid-hold (Alt+Tab) never delivers the keyup: reset.
    const reset = () => setSpaceDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', reset);
    };
  }, []);

  // Ctrl+wheel zoom to cursor (native listener so preventDefault works).
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const strip = stripRef.current;
      const current = zoomRef.current;
      const step = event.deltaY < 0 ? 0.1 : -0.1;
      const next = clampZoom(current + step);
      if (next === current) return;
      const rect = el.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      const contentX = el.scrollLeft + cursorX;
      const contentY = el.scrollTop + cursorY;
      const ratio = next / current;
      if (strip) strip.style.setProperty('zoom', String(next));
      el.scrollLeft = contentX * ratio - cursorX;
      el.scrollTop = contentY * ratio - cursorY;
      zoomRef.current = next;
      setZoom(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Pan from anywhere with middle-drag or Space+drag (including over
    // frames); plain drag pans only from empty background (not frames).
    const isMiddle = event.button === 1;
    const isSpacePan = event.button === 0 && spaceDown;
    const isBackgroundPan =
      event.button === 0 && !(event.target as HTMLElement).closest('.viewport-canvas, button');
    if (!isMiddle && !isSpacePan && !isBackgroundPan) return;
    if (isMiddle) event.preventDefault();
    panStart.current = {
      x: event.clientX,
      y: event.clientY,
      left: event.currentTarget.scrollLeft,
      top: event.currentTarget.scrollTop,
    };
    setPanning(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = panStart.current;
    if (!start) return;
    event.currentTarget.scrollLeft = start.left - (event.clientX - start.x);
    event.currentTarget.scrollTop = start.top - (event.clientY - start.y);
  };
  const endPan = () => {
    panStart.current = null;
    setPanning(false);
  };

  return (
    <div className="viewport-wrap">
      <div
        ref={viewportRef}
        className={`viewport${panning ? ' is-panning' : spaceDown ? ' is-space-pan' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      >
        <div ref={stripRef} className="viewport-strip" style={{ zoom }}>
          {printFormat && printBreakpoint ? (
<BreakpointFrame
              key="__print__"
              breakpoint={printBreakpoint}
              project={project}
              page={page}
              tokenVars={tokenVars}
              isActive
              selectedIds={selectedIds}
              zoom={zoom}
              resizeAxes={resizeAxes}
              assetUrlForPath={assetUrlForPath}
              onSelect={onSelect}
              onActivate={() => undefined}
              onResizeCommit={onResizeCommit}
              previewMode={previewMode}
              onPreviewNavigate={onPreviewNavigate}
              onCanvasNodePointerDown={onCanvasNodePointerDown}
              dropTarget={dropTarget}
              showRulers={showRulers}
              showGrid={showGrid}
              snap={snap}
              aspectRatio={printFormat.widthMm / printFormat.heightMm}
              printFormat={printFormat}
              headerLabel={`${printFormatLabel(printFormat)} · ${printFormat.widthMm}×${printFormat.heightMm}mm · margin ${printFormat.marginMm}mm`}
              targetBreakpointId={null}
              onEditPrintFormat={onEditPrintFormat}
              onExportPrint={onExportPrint}
              externalStyleOverrides={animOverrides}
              onContentChange={onContentChange}
              onRequestFieldEdit={onRequestFieldEdit}
              onNodeContextMenu={onNodeContextMenu}
            />
          ) : (
            enabled.map((bp) => (
              <BreakpointFrame
                key={bp.id}
                breakpoint={bp}
                project={project}
                page={page}
                tokenVars={tokenVars}
                isActive={bp.id === activeBreakpointId}
                selectedIds={selectedIds}
                zoom={zoom}
                resizeAxes={resizeAxes}
                assetUrlForPath={assetUrlForPath}
                onSelect={onSelect}
                onActivate={onActivateBreakpoint}
                onResizeCommit={onResizeCommit}
                previewMode={previewMode}
                onPreviewNavigate={onPreviewNavigate}
                onCanvasNodePointerDown={onCanvasNodePointerDown}
                dropTarget={dropTarget}
                showRulers={showRulers}
                showGrid={showGrid}
                snap={snap}
                aspectRatio={ratioFor(bp.width)}
                externalStyleOverrides={animOverrides}
                onContentChange={onContentChange}
                onRequestFieldEdit={onRequestFieldEdit}
                onNodeContextMenu={onNodeContextMenu}
              />
            ))
          )}
          {!printBreakpoint && enabled.length === 0 && (
            <p className="viewport-empty">No breakpoints are enabled. Enable one to see the canvas.</p>
          )}
        </div>
      </div>
      <span className="viewport-badge">
        {printBreakpoint
          ? `${previewMode ? 'Preview' : 'Edit'} · Print · 1 sheet`
          : `${previewMode ? 'Preview' : 'Edit'} · ${enabled.length} breakpoints`}
      </span>
      <div className="viewport-controls" role="group" aria-label="Canvas tools">
        {onTogglePreview && (
          <button
            type="button"
            className={`viewport-control${previewMode ? ' is-on' : ''}`}
            aria-pressed={previewMode}
            onClick={onTogglePreview}
            title="Preview mode: node actions fire; selection is off"
          >
            {previewMode ? 'Preview' : 'Edit'}
          </button>
        )}
        <button
          type="button"
          className={`viewport-control${showRulers ? ' is-on' : ''}`}
          aria-pressed={showRulers}
          onClick={() => setShowRulers((v) => !v)}
        >
          Rulers
        </button>
        <button
          type="button"
          className={`viewport-control${showGrid ? ' is-on' : ''}`}
          aria-pressed={showGrid}
          onClick={() => setShowGrid((v) => !v)}
        >
          Grid
        </button>
        <button
          type="button"
          className={`viewport-control${snap ? ' is-on' : ''}`}
          aria-pressed={snap}
          onClick={() => setSnap((v) => !v)}
        >
          Snap
        </button>
        {!printBreakpoint && (
        <>
        <label className="viewport-aspect">
          <span className="sr-only">Frame aspect ratio</span>
          <select
            aria-label="Frame aspect ratio"
            value={aspect}
            onChange={(event) => setAspect(event.target.value as AspectChoice)}
          >
            <option value="auto">Auto (by width)</option>
            <option value="16:9">16:9</option>
            <option value="4:3">4:3</option>
            <option value="1:1">1:1</option>
            <option value="9:16">9:16</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        {aspect === 'custom' && (
          <span className="viewport-aspect-custom">
            <NumberField
              ariaLabel="Custom aspect width"
              value={customW}
              min={1}
              onChange={setCustomW}
            />
            :
            <NumberField
              ariaLabel="Custom aspect height"
              value={customH}
              min={1}
              onChange={setCustomH}
            />
          </span>
        )}
        </>
        )}
        <span className="toolbar-divider" />
        <button type="button" className="viewport-control" aria-label="Zoom out" onClick={() => setZoomClamped(zoom - 0.25)}>
          −
        </button>
        <button
          type="button"
          className="viewport-control viewport-zoom-level"
          aria-label={`Reset zoom, currently ${Math.round(zoom * 100)}%`}
          onClick={() => setZoomClamped(1)}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" className="viewport-control" aria-label="Zoom in" onClick={() => setZoomClamped(zoom + 0.25)}>
          +
        </button>
      </div>
    </div>
  );
}
