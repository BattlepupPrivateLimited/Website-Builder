import { useMemo } from 'react';
import { effectivePropsByNodeId } from '../core/breakpoints';
import { tokensToCss } from '../core/tokens';
import type { PageFile, ProjectFile } from '../core/types';
import { NodeView } from './NodeView';

interface ViewportProps {
  project: ProjectFile;
  page: PageFile;
  selectedId: string | null;
  activeBreakpointId: string | null;
  onSelect: (id: string) => void;
  onActivateBreakpoint: (breakpointId: string | null) => void;
}

/**
 * Side-by-side breakpoint canvas: one frame per enabled breakpoint at its
 * real width, in ascending order. Each frame renders the page with that
 * breakpoint's effective (cascaded) props; selection is shared across frames.
 */
export function Viewport({
  project,
  page,
  selectedId,
  activeBreakpointId,
  onSelect,
  onActivateBreakpoint,
}: ViewportProps) {
  const enabled = project.breakpoints.filter((bp) => bp.enabled);
  const tokenCss = useMemo(() => tokensToCss(project.tokens), [project.tokens]);

  return (
    <div className="viewport">
      {tokenCss && <style>{tokenCss}</style>}
      <div className="viewport-strip">
        {enabled.map((bp) => (
          <section key={bp.id} className="breakpoint-frame" aria-label={`${bp.name}, ${bp.width}px`}>
            <button
              type="button"
              className={`breakpoint-frame-header${bp.id === activeBreakpointId ? ' is-active' : ''}`}
              aria-pressed={bp.id === activeBreakpointId}
              onClick={() => onActivateBreakpoint(bp.id)}
            >
              <span>{bp.name}</span>
              <span className="breakpoint-frame-width">{bp.width}px</span>
            </button>
            <div
              className="viewport-canvas"
              style={{ width: bp.width }}
              onClick={() => onSelect(page.root.id)}
            >
              <NodeView
                node={page.root}
                selectedId={selectedId}
                onSelect={onSelect}
                effectivePropsById={effectivePropsByNodeId(page.root, project.breakpoints, bp.id)}
              />
            </div>
          </section>
        ))}
        {enabled.length === 0 && (
          <p className="viewport-empty">No breakpoints are enabled. Enable one to see the canvas.</p>
        )}
      </div>
      <span className="viewport-badge">Preview · {enabled.length} breakpoints</span>
    </div>
  );
}
