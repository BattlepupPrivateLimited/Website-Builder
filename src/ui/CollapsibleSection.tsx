import { useState, type ReactNode } from 'react';

/**
 * Shared collapsible panel section (SPEC-0005 Req 7, M6 #37): header
 * toggle button with `aria-expanded`, keyboard accessible (native button),
 * state persisted in localStorage; default expanded.
 */

const STORAGE_KEY = 'website-builder:collapsed-sections';

function readCollapsed(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'boolean') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeCollapsed(map: Record<string, boolean>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Best effort (private mode/quota): collapsing still works for the session.
  }
}

interface CollapsibleSectionProps {
  /** Stable id used for persistence and aria-controls. */
  id: string;
  title: string;
  className?: string;
  ariaLabel?: string;
  /** Actions rendered beside the title (e.g. "+ Page"). */
  headerActions?: ReactNode;
  children: ReactNode;
}

export function CollapsibleSection({
  id,
  title,
  className,
  ariaLabel,
  headerActions,
  children,
}: CollapsibleSectionProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() => readCollapsed()[id] === true);
  const toggle = () => {
    setCollapsed((current) => {
      const next = !current;
      writeCollapsed({ ...readCollapsed(), [id]: next });
      return next;
    });
  };
  const bodyId = `collapsible-${id}`;
  return (
    <section className={`panel-section${className ? ` ${className}` : ''}`} aria-label={ariaLabel}>
      <div className="panel-section-header">
        <h2 className="panel-title">
          <button
            type="button"
            className="panel-section-toggle"
            aria-expanded={!collapsed}
            aria-controls={bodyId}
            aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${title}`}
            onClick={toggle}
          >
            <span aria-hidden>{collapsed ? '▸' : '▾'}</span>
            <span>{title}</span>
          </button>
        </h2>
        {headerActions}
      </div>
      {!collapsed && (
        <div id={bodyId} className="panel-section-body">
          {children}
        </div>
      )}
    </section>
  );
}
