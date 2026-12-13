import type { PageFile, ProjectFile } from '../core/types';

interface PageListProps {
  project: ProjectFile;
  pages: Record<string, PageFile>;
  activePageId: string;
  onSwitch: (pageId: string) => void;
  onAdd: () => void;
}

export function PageList({ project, pages, activePageId, onSwitch, onAdd }: PageListProps) {
  return (
    <section className="panel-section page-list">
      <div className="page-list-header">
        <h2 className="panel-title">Pages</h2>
        <button type="button" className="button ghost page-add-button" onClick={onAdd}>
          + Page
        </button>
      </div>
      <ul className="page-list-items">
        {project.pages.map((entry) => {
          const page = pages[entry.id];
          const isActive = entry.id === activePageId;
          return (
            <li key={entry.id}>
              <button
                type="button"
                className={`page-row${isActive ? ' is-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSwitch(entry.id)}
              >
                <span className="page-row-name">{page?.name ?? entry.id}</span>
                <span className="page-row-slug">{entry.slug === '' ? '/' : `/${entry.slug}`}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
