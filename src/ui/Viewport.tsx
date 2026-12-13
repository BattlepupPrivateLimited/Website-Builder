import { memo, useMemo, type CSSProperties } from 'react';
import { effectivePropsByNodeId, sortBreakpoints } from '../core/breakpoints';
import { tokenCssVarMap } from '../core/tokens';
import type { Breakpoint, PageFile, ProjectFile } from '../core/types';
import { NodeView } from './NodeView';

interface ViewportProps {
  project: ProjectFile;
  page: PageFile;
  selectedId: string | null;
  activeBreakpointId: string | null;
  onSelect: (id: string) => void;
  onActivateBreakpoint: (breakpointId: string | null) => void;
}

interface FrameProps {
  breakpoint: Breakpoint;
  project: ProjectFile;
  page: PageFile;
  tokenVars: Record<string, string>;
  isActive: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onActivate: (id: string) => void;
}

const BreakpointFrame = memo(function BreakpointFrame({
  breakpoint,
  project,
  page,
  tokenVars,
  isActive,
  selectedId,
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
        onClick={() => onSelect(page.root.id)}
      >
        <NodeView
          node={page.root}
          selectedId={selectedId}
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
  selectedId,
  activeBreakpointId,
  onSelect,
  onActivateBreakpoint,
}: ViewportProps) {
  const enabled = sortBreakpoints(project.breakpoints).filter((bp) => bp.enabled);
  const tokenVars = useMemo(() => tokenCssVarMap(project.tokens), [project.tokens]);

  return (
    <div className="viewport">
      <div className="viewport-strip">
        {enabled.map((bp) => (
          <BreakpointFrame
            key={bp.id}
            breakpoint={bp}
            project={project}
            page={page}
            tokenVars={tokenVars}
            isActive={bp.id === activeBreakpointId}
            selectedId={selectedId}
            onSelect={onSelect}
            onActivate={onActivateBreakpoint}
          />
        ))}
        {enabled.length === 0 && (
          <p className="viewport-empty">No breakpoints are enabled. Enable one to see the canvas.</p>
        )}
      </div>
      <span className="viewport-badge">Preview · {enabled.length} breakpoints</span>
    </div>
  );
}
