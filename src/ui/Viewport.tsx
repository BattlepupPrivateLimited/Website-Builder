import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { effectivePropsByNodeId, sortBreakpoints } from '../core/breakpoints';
import { expandComponentInstances, findComponentDef } from '../core/components';
import { tokenCssVarMap } from '../core/tokens';
import type { Breakpoint, PageFile, ProjectFile, SceneNode } from '../core/types';
import { NodeView, type SelectModifiers } from './NodeView';

interface ViewportProps {
  project: ProjectFile;
  page: PageFile;
  selectedIds: string[];
  activeBreakpointId: string | null;
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  onActivateBreakpoint: (breakpointId: string | null) => void;
  /** Canvas zoom is owned here; resize deltas need it (SPEC-0002 Q20). */
  onResizeCommit?: (nodeId: string, size: { width?: string; height?: string }) => void;
  /** Whether width/height resizing applies to the current selection (Q20). */
  resizeAxes?: { width: boolean; height: boolean };
  /** Resolve local asset paths to canvas object URLs (M4 Q25). */
  assetUrlForPath?: (path: string) => string | undefined;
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
}

function escapeSelectorValue(value: string): string {
  return value.replace(/["\\]/g, (ch) => `\\${ch}`);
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

/**
 * Pointer resize handles for the selected node (SPEC-0002 Q17/Q20):
 * right edge = width, bottom edge = height, corner = both. Pointer-only
 * enhancers (aria-hidden, not focusable) — the inspector Width/Height
 * fields are the full keyboard path. Preview is local state; commit fires
 * once on release.
 */
function ResizeHandles({
  box,
  axes,
  zoom,
  onPreview,
  onCommit,
}: {
  box: ResizeBox;
  axes: { width: boolean; height: boolean };
  zoom: number;
  onPreview: (size: { width?: string; height?: string } | null) => void;
  onCommit: (size: { width?: string; height?: string }) => void;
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
    drag.current = {
      startX: event.clientX,
      startY: event.clientY,
      startWidth: box.width / zoom,
      startHeight: box.height / zoom,
      active,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const sizeFrom = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return null;
    const size: { width?: string; height?: string } = {};
    if (current.active.width) {
      size.width = `${Math.max(0, Math.round(current.startWidth + (event.clientX - current.startX) / zoom))}px`;
    }
    if (current.active.height) {
      size.height = `${Math.max(0, Math.round(current.startHeight + (event.clientY - current.startY) / zoom))}px`;
    }
    return size;
  };

  const end = (event: ReactPointerEvent<HTMLDivElement>) => {
    const size = drag.current ? sizeFrom(event) : null;
    drag.current = null;
    onPreview(null);
    if (size) onCommit(size);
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
          onPointerCancel={end}
        />
      )}
      {axes.height && (
        <div
          className="resize-handle is-south"
          data-resize="height"
          onPointerDown={(event) => begin(event, { width: false, height: true })}
          onPointerMove={(event) => onPreview(sizeFrom(event))}
          onPointerUp={end}
          onPointerCancel={end}
        />
      )}
      {axes.width && axes.height && (
        <div
          className="resize-handle is-south-east"
          data-resize="both"
          onPointerDown={(event) => begin(event, { width: true, height: true })}
          onPointerMove={(event) => onPreview(sizeFrom(event))}
          onPointerUp={end}
          onPointerCancel={end}
        />
      )}
    </div>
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
}: FrameProps) {
  const instanceIds = useMemo(() => collectInstanceIds(page.root), [page.root]);

  const expandedRoot = useMemo(() => {
    try {
      return expandComponentInstances(page.root, project.components, project.breakpoints, breakpoint.id);
    } catch {
      // Unknown component / contract violation: show what renders and mark
      // the rest instead of blanking the canvas.
      return replaceMissingInstances(page.root, project);
    }
  }, [page.root, project, breakpoint.id]);

  const effectivePropsById = useMemo(
    () => effectivePropsByNodeId(expandedRoot, project.breakpoints, breakpoint.id),
    [expandedRoot, project.breakpoints, breakpoint.id],
  );

  const resolveSelectId = useMemo(
    () => (id: string) => resolveExpandedSelectId(id, instanceIds),
    [instanceIds],
  );

  const frameStyle = { width: breakpoint.width, ...tokenVars } as CSSProperties;
  const canvasRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<ResizeBox | null>(null);
  const [preview, setPreview] = useState<{ width?: string; height?: string } | null>(null);

  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const showHandles = isActive && selectedId !== null && resizeAxes !== undefined && (resizeAxes.width || resizeAxes.height);

  // Locate the selected node's rendered element (expanded instances render
  // under reminted ids) and position handles in canvas content coordinates.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !showHandles || !selectedId) {
      setBox(null);
      return;
    }
    const target =
      canvas.querySelector<HTMLElement>(`[data-node-id="${escapeSelectorValue(selectedId)}"]`) ??
      [...canvas.querySelectorAll<HTMLElement>('[data-node-id]')].find((el) =>
        el.dataset.nodeId ? resolveExpandedSelectId(el.dataset.nodeId, instanceIds) === selectedId : false,
      );
    if (!target) {
      setBox(null);
      return;
    }
    const targetRect = target.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    setBox({
      left: (targetRect.left - canvasRect.left) / zoom + canvas.scrollLeft,
      top: (targetRect.top - canvasRect.top) / zoom + canvas.scrollTop,
      width: targetRect.width / zoom,
      height: targetRect.height / zoom,
    });
  }, [showHandles, selectedId, expandedRoot, instanceIds, zoom, preview]);

  const styleOverrides = useMemo(() => {
    if (!preview || !box || !selectedId) return undefined;
    const canvas = canvasRef.current;
    const target =
      canvas?.querySelector<HTMLElement>(`[data-node-id="${escapeSelectorValue(selectedId)}"]`) ??
      (canvas
        ? [...canvas.querySelectorAll<HTMLElement>('[data-node-id]')].find((el) =>
            el.dataset.nodeId ? resolveExpandedSelectId(el.dataset.nodeId, instanceIds) === selectedId : false,
          )
        : undefined);
    if (!target?.dataset.nodeId) return undefined;
    return new Map([[target.dataset.nodeId, { ...preview }]]);
  }, [preview, box, selectedId, instanceIds]);

  return (
    <section className="breakpoint-frame" aria-label={`${breakpoint.name}, ${breakpoint.width}px`}>
      <button
        type="button"
        className={`breakpoint-frame-header${isActive ? ' is-active' : ''}`}
        aria-current={isActive || undefined}
        onClick={() => onActivate(breakpoint.id)}
      >
        <span>{breakpoint.name}</span>
        <span className="breakpoint-frame-width">{breakpoint.width}px</span>
      </button>
      {/*
        Non-active frames are inert previews: their (real but duplicated)
        controls stay out of the tab order and assistive tree. Clicking the
        frame header activates the breakpoint and makes the frame live.
      */}
      <div
        ref={canvasRef}
        className="viewport-canvas"
        style={frameStyle}
        inert={!isActive}
        aria-hidden={!isActive || undefined}
        onClick={(event) =>
          onSelect(page.root.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey })
        }
      >
        <NodeView
          node={expandedRoot}
          selectedIds={selectedIds}
          onSelect={onSelect}
          effectivePropsById={effectivePropsById}
          resolveSelectId={resolveSelectId}
          styleOverrides={styleOverrides}
          assetUrlForPath={assetUrlForPath}
        />
        {showHandles && box && resizeAxes && selectedId && (
          <ResizeHandles
            box={box}
            axes={resizeAxes}
            zoom={zoom}
            onPreview={setPreview}
            onCommit={(size) => onResizeCommit?.(selectedId, size)}
          />
        )}
      </div>
    </section>
  );
});

/**
 * Side-by-side breakpoint canvas: one frame per enabled breakpoint at its
 * real width, ascending, each rendered with that breakpoint's cascaded
 * props and component instances expanded for that breakpoint (SPEC-0002).
 * Project tokens are scoped as custom properties on each frame (not a
 * global `:root` block), so they cannot collide with or leak into editor
 * chrome styles. Selection is shared across frames.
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
}: ViewportProps) {
  const enabled = sortBreakpoints(project.breakpoints).filter((bp) => bp.enabled);
  const tokenVars = useMemo(() => tokenCssVarMap(project.tokens), [project.tokens]);
  const [zoom, setZoom] = useState(1);
  const [panning, setPanning] = useState(false);
  const panStart = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  const setZoomClamped = (next: number) => setZoom(Math.min(2, Math.max(0.25, Math.round(next * 100) / 100)));

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Drag-to-pan starts only from empty viewport background (not frames/buttons),
    // and only with the primary pointer.
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest('.viewport-canvas, button')) return;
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
        className={`viewport${panning ? ' is-panning' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      >
        <div className="viewport-strip" style={{ zoom }}>
        {enabled.map((bp) => (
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
          />
        ))}
        {enabled.length === 0 && (
          <p className="viewport-empty">No breakpoints are enabled. Enable one to see the canvas.</p>
        )}
        </div>
      </div>
      <span className="viewport-badge">Preview · {enabled.length} breakpoints</span>
      <div className="viewport-controls" role="group" aria-label="Canvas zoom">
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
