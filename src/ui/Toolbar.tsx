import { Suspense, lazy, useEffect, useRef, useState } from 'react';

// Deferred (SPEC-0008 A1 budget): only relevant once the browser offers install.
const InstallButton = lazy(() => import('./PwaControls').then((m) => ({ default: m.InstallButton })));

interface ToolbarProps {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onNew: () => void;
  onSave: () => void;
  onLoad: (file: File) => void;
  onOpenFolder: () => void;
  onExport: () => void;
  /** Primary export button label (print designs export one HTML file). */
  exportLabel?: string;
  exportTitle?: string;
  /** Optional folder export (SPEC-0006 R7); caret menu renders only when set. */
  onExportFolder?: () => void;
  /** Bound project folder name, or null when saving downloads a ZIP. */
  folderName: string | null;
  /** File System Access availability (folder button disabled without it). */
  fsaSupported: boolean;
  /** Differs from the last explicit folder/ZIP save (M4 Q6). */
  dirty: boolean;
  /** True when the IndexedDB draft write is failing (localStorage mirror still runs). */
  draftFailed?: boolean;
  /** Open the page & site settings dialog (moved out of the right panel). */
  onSettings: () => void;
}

export function Toolbar({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onNew,
  onSave,
  onLoad,
  onOpenFolder,
  onExport,
  exportLabel,
  exportTitle,
  onExportFolder,
  folderName,
  fsaSupported,
  dirty,
  draftFailed = false,
  onSettings,
}: ToolbarProps) {
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportCaretRef = useRef<HTMLButtonElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!exportMenuOpen) return;
    exportMenuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
  }, [exportMenuOpen]);
  return (
    <header className="toolbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
            <rect x="8" y="2" width="8" height="6" rx="1.5" fill="currentColor" />
            <rect x="2" y="16" width="8" height="6" rx="1.5" fill="currentColor" />
            <path
              d="M12 8v4M6 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
        </span>
        Website Builder
      </div>

      <div className="toolbar-actions">
        <span className="toolbar-status" role="status">
          <span className="toolbar-folder" title={folderName ? `Saving to folder “${folderName}”` : 'No folder bound — Save downloads a project ZIP'}>
            {folderName ?? 'No folder'}
          </span>
          <span
            className={`toolbar-dirty${dirty ? ' is-dirty' : ''}`}
            title={dirty ? 'Unsaved to folder/ZIP (draft autosave still runs)' : 'Saved'}
          >
            <span aria-hidden>{dirty ? '●' : '✓'}</span>
            <span className="sr-only">{dirty ? 'Unsaved changes' : 'Saved'}</span>
          </span>
          {draftFailed && (
            <span className="toolbar-draft-failed" role="alert" title="Browser draft storage (IndexedDB) is failing; the localStorage mirror still saves project/pages. Free space or use Save.">
              Draft save failed
            </span>
          )}
        </span>
        <span className="toolbar-divider" />
        <button className="button ghost" onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)">
          Undo
        </button>
        <button
          className="button ghost"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
        >
          Redo
        </button>
        <span className="toolbar-divider" />
        <button className="button ghost" onClick={onNew}>
          New
        </button>
        <button
          className="button ghost"
          onClick={onOpenFolder}
          disabled={!fsaSupported}
          title={fsaSupported ? 'Open a project folder (project.json + pages/ + assets/)' : 'Project folders need the File System Access API (Chrome/Edge); use Load ZIP instead'}
        >
          Open folder
        </button>
        <button className="button ghost" onClick={onSave} title={folderName ? `Save project to folder “${folderName}”` : 'Download project ZIP'}>
          Save
        </button>
        <label className="button ghost file-button" title="Open a project ZIP, or a legacy single-document JSON">
          Load
          <input
            type="file"
            accept=".zip,application/zip,application/json,.json"
            aria-label="Load project ZIP or legacy JSON"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onLoad(file);
              event.target.value = '';
            }}
          />
        </label>
        <Suspense fallback={null}>
          <InstallButton />
        </Suspense>
        <button
          className="button ghost toolbar-icon-button"
          onClick={onSettings}
          aria-label="Page and project settings"
          title="Page and project settings (metadata used by export)"
        >
          <span aria-hidden>⚙</span>
        </button>
        <div
          className="export-menu-wrap"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setExportMenuOpen(false);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && exportMenuOpen) {
              event.preventDefault();
              setExportMenuOpen(false);
              exportCaretRef.current?.focus();
            }
          }}
        >
          <button
            className="button primary"
            onClick={onExport}
            title={exportTitle ?? 'Download the exported static site as a ZIP'}
          >
            {exportLabel ?? 'Export site'}
          </button>
          {onExportFolder && (
            <>
              <button
                type="button"
                ref={exportCaretRef}
                className="button primary export-menu-caret"
                aria-label="More export options"
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                onClick={() => setExportMenuOpen((value) => !value)}
              >
                <span aria-hidden>▾</span>
              </button>
              {exportMenuOpen && (
                <div ref={exportMenuRef} className="export-menu" role="menu" aria-label="Export options">
                  <button
                    type="button"
                    role="menuitem"
                    className="export-menu-item"
                    disabled={!fsaSupported}
                    title={
                      fsaSupported
                        ? 'Write the exported site into a dist-site/ folder you choose'
                        : 'Export to folder needs the File System Access API (Chrome/Edge); use the ZIP export instead'
                    }
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportFolder();
                    }}
                  >
                    Export site to folder…
                    {!fsaSupported && <span className="export-menu-note">Needs Chrome/Edge</span>}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </header>
  );
}
