interface ToolbarProps {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onNew: () => void;
  onSave: () => void;
  onLoad: (file: File) => void;
  onExport: () => void;
}

export function Toolbar({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onNew,
  onSave,
  onLoad,
  onExport,
}: ToolbarProps) {
  return (
    <header className="toolbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
            <rect x="8" y="2" width="8" height="6" rx="1.5" fill="currentColor" />
            <rect x="2" y="16" width="8" height="6" rx="1.5" fill="currentColor" />
            <rect x="14" y="16" width="8" height="6" rx="1.5" fill="currentColor" />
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
        <button className="button ghost" onClick={onSave}>
          Save
        </button>
        <label className="button ghost file-button">
          Load
          <input
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onLoad(file);
              event.target.value = '';
            }}
          />
        </label>
        <button className="button primary" onClick={onExport}>
          Export HTML
        </button>
      </div>
    </header>
  );
}
