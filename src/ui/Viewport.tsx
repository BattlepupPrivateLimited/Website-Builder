import { memo, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { effectivePropsByNodeId, sortBreakpoints } from '../core/breakpoints';
import { tokenCssVarMap } from '../core/tokens';
import type { Breakpoint, PageFile, ProjectFile } from '../core/types';
import { NodeView, type SelectModifiers } from './NodeView';

interface ViewportProps {
  project: ProjectFile;
  page: PageFile;
  selectedIds: string[];
  activeBreakpointId: string | null;
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  onActivateBreakpoint: (breakpointId: string | null) => void;
}

interface FrameProps {
  breakpoint: Breakpoint;
  project: ProjectFile;
  page: PageFile;
  tokenVars: Record<string, string>;
  isActive: boolean;
  selectedIds: string[];
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  onActivate: (id: string) => void;
}

const BreakpointFrame = memo(function BreakpointFrame({
  breakpoint,
  project,
  page,
  tokenVars,
  isActive,
  selectedIds,
  onSelect,
  onActivate,
}: FrameProps) {
  const effectivePropsById = useMemo(
    () => effectivePropsByNodeId(page.root, project.breakpoints, breakpoint.id),
    [page.root, project.breakpoints, breakpoint.id],
  );
  const frameStyle = { width: breakpoint.width, ...tokenVars } as CSSProperties;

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
        className="viewport-canvas"
        style={frameStyle}
        inert={!isActive}
        aria-hidden={!isActive || undefined}
        onClick={(event) =>
          onSelect(page.root.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey })
        }
      >
        <NodeView
          node={page.root}
          selectedIds={selectedIds}
          onSelect={onSelect}
          effectivePropsById={effectivePropsById}
        />
      </div>
    </section>
  );
});

/**
 * Side-by-side breakpoint canvas: one frame per enabled breakpoint at its
 * real width, ascending, each rendered with that breakpoint's cascaded
 * props. Project tokens are scoped as custom properties on each frame (not
 * a global `:root` block), so they cannot collide with or leak into editor
 * chrome styles. Selection is shared across frames.
 */
export function Viewport({
  project,
  page,
  selectedIds,
  activeBreakpointId,
  onSelect,
  onActivateBreakpoint,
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
            onSelect={onSelect}
            onActivate={onActivateBreakpoint}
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
