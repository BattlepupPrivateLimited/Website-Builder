import { useState } from 'react';
import { printFormatLabel } from '../core/project';
import type { PageFile, ProjectFile } from '../core/types';
import { CollapsibleSection } from './CollapsibleSection';
import { InlineConfirm } from './InlineConfirm';

interface PageListProps {
  project: ProjectFile;
  pages: Record<string, PageFile>;
  activePageId: string;
  onSwitch: (pageId: string) => void;
  onAdd: () => void;
  /** Open the new-print-design dialog (SPEC-0007 S4). */
  onAddPrint?: () => void;
  /** Delete a page (the last remaining web page stays undeletable). */
  onDelete?: (pageId: string) => void;
  /** While a component subscene is open, page switching is disabled (SPEC-0002 Q19). */
  disabled?: boolean;
}

/**
 * Pages panel (SPEC-0007 R8): web pages (nav order) and print designs
 * (creation order) in labelled groups, never interleaved — print designs
 * cannot enter nav/sitemap order.
 */
export function PageList({ project, pages, activePageId, onSwitch, onAdd, onAddPrint, onDelete, disabled = false }: PageListProps) {
  const webEntries = project.pages.filter((entry) => pages[entry.id]?.kind !== 'print');
  const printEntries = project.pages.filter((entry) => pages[entry.id]?.kind === 'print');
  const webCount = webEntries.length;
  // In-place delete confirmation (no blocking window.confirm), matching the
  // component and animation clip delete pattern.
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);

  const renderRow = (entry: (typeof project.pages)[number]) => {
    const page = pages[entry.id];
    const isPrint = page?.kind === 'print';
    const isActive = entry.id === activePageId;
    const canDelete = !disabled && (isPrint || webCount > 1);
    const format = page?.printFormat;
    return (
      <li key={entry.id} className="page-row-item">
        <button
          type="button"
          className={`page-row${isActive ? ' is-active' : ''}${isPrint ? ' is-print' : ''}`}
          aria-current={isActive ? 'page' : undefined}
          disabled={disabled}
          onClick={() => onSwitch(entry.id)}
          title={
            isPrint && format
              ? `${format.widthMm}×${format.heightMm}mm · safe margin ${format.marginMm}mm`
              : undefined
          }
        >
          {isPrint && format ? (
            <>
              <span className="page-row-print-main">
                <span className="page-row-name">{page?.name ?? entry.id}</span>
                <span className="page-row-badge">PRINT · {printFormatLabel(format)}</span>
              </span>
              <span className="page-row-print-meta">
                trim {format.widthMm}×{format.heightMm}mm · safe {format.marginMm}mm
              </span>
            </>
          ) : (
            <>
              <span className="page-row-name">{page?.name ?? entry.id}</span>
              <span className="page-row-slug">{entry.slug === '' ? '/' : `/${entry.slug}`}</span>
            </>
          )}
        </button>
        {onDelete && (
          <button
            type="button"
            className="page-row-delete"
            aria-label={`Delete page ${page?.name ?? entry.id}`}
            title={
              canDelete
                ? 'Delete this page (undoable)'
                : isPrint
                  ? 'Page switching is disabled'
                  : 'A project needs at least one web page'
            }
            disabled={!canDelete}
            onClick={() => setConfirmingDeleteId(entry.id)}
          >
            <span aria-hidden>×</span>
          </button>
        )}
        {onDelete && confirmingDeleteId === entry.id && (
          <InlineConfirm
            message={`Delete page “${page?.name ?? entry.id}”?`}
            confirmLabel="Delete page"
            onConfirm={() => {
              setConfirmingDeleteId(null);
              onDelete(entry.id);
            }}
            onCancel={() => setConfirmingDeleteId(null)}
          />
        )}
      </li>
    );
  };

  return (
    <CollapsibleSection
      id="pages"
      title="Pages"
      className="page-list"
      headerActions={
        <>
          <button type="button" className="button ghost page-add-button" onClick={onAdd} disabled={disabled}>
            + Page
          </button>
          {onAddPrint && (
            <button type="button" className="button ghost page-add-button" onClick={onAddPrint} disabled={disabled}>
              + Print
            </button>
          )}
        </>
      }
    >
      <h3 className="page-group-title">Web pages</h3>
      <ul className="page-list-items">{webEntries.map(renderRow)}</ul>
      {printEntries.length > 0 && (
        <>
          <h3 className="page-group-title">Print designs</h3>
          <ul className="page-list-items">{printEntries.map(renderRow)}</ul>
        </>
      )}
    </CollapsibleSection>
  );
}
