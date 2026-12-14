import type { PageFile, ProjectFile } from '../core/types';
import { CollapsibleSection } from './CollapsibleSection';

interface PageListProps {
  project: ProjectFile;
  pages: Record<string, PageFile>;
  activePageId: string;
  onSwitch: (pageId: string) => void;
  onAdd: () => void;
  /** Delete a page (the last remaining page stays undeletable). */
  onDelete?: (pageId: string) => void;
  /** While a component subscene is open, page switching is disabled (SPEC-0002 Q19). */
  disabled?: boolean;
}

export function PageList({ project, pages, activePageId, onSwitch, onAdd, onDelete, disabled = false }: PageListProps) {
  return (
    <CollapsibleSection
      id="pages"
      title="Pages"
      className="page-list"
      headerActions={
        <button type="button" className="button ghost page-add-button" onClick={onAdd} disabled={disabled}>
          + Page
        </button>
      }
    >
      <ul className="page-list-items">
        {project.pages.map((entry) => {
          const page = pages[entry.id];
          const isActive = entry.id === activePageId;
          return (
            <li key={entry.id} className="page-row-item">
              <button
                type="button"
                className={`page-row${isActive ? ' is-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                disabled={disabled}
                onClick={() => onSwitch(entry.id)}
              >
                <span className="page-row-name">{page?.name ?? entry.id}</span>
                <span className="page-row-slug">{entry.slug === '' ? '/' : `/${entry.slug}`}</span>
              </button>
              {onDelete && (
                <button
                  type="button"
                  className="page-row-delete"
                  aria-label={`Delete page ${page?.name ?? entry.id}`}
                  title={
                    project.pages.length <= 1
                      ? 'A project needs at least one page'
                      : 'Delete this page (undoable)'
                  }
                  disabled={disabled || project.pages.length <= 1}
                  onClick={() => onDelete(entry.id)}
                >
                  <span aria-hidden>×</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </CollapsibleSection>
  );
}
