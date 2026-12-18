import type { AssetEntry } from '../core/types';
import { CollapsibleSection } from './CollapsibleSection';

interface AssetsPanelProps {
  /** Bottom-drawer mount (SPEC-0007): no section chrome; Import lives in the drawer bar. */
  bare?: boolean;
  assets: readonly AssetEntry[];
  /** Manifest paths whose bytes are loaded in this session. */
  presentPaths: ReadonlySet<string>;
  /** Live reference counts by asset path (delete guard, Q16). */
  refCounts: ReadonlyMap<string, number>;
  /** True when the current selection can take an asset `src`. */
  canApply: boolean;
  onImport: (files: File[]) => void;
  onApply: (path: string) => void;
  onDelete: (path: string) => void;
}

function formatSize(size?: number): string {
  if (size === undefined) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/** Project assets (M4): import with dedupe, apply to the selected media node, guarded delete. */
export function AssetsPanel({ bare = false, assets, presentPaths, refCounts, canApply, onImport, onApply, onDelete }: AssetsPanelProps) {
  const content = (
    <>
      {assets.length === 0 ? (
        <p className="panel-empty">No assets yet. Import images or media to use them from the inspector.</p>
      ) : (
        <ul className="asset-list">
          {assets.map((asset) => {
            const refs = refCounts.get(asset.path) ?? 0;
            const missing = !presentPaths.has(asset.path);
            return (
              <li key={asset.path} className="asset-row">
                <div className="asset-row-main">
                  <span className="asset-row-name" title={asset.path}>
                    {asset.name}
                  </span>
                  <span className="asset-row-meta">
                    {asset.path}
                    {asset.size !== undefined ? ` · ${formatSize(asset.size)}` : ''}
                    {refs > 0 ? ` · ${refs} reference${refs === 1 ? '' : 's'}` : ''}
                  </span>
                  {missing && <span className="asset-missing">File missing — re-import to save</span>}
                </div>
                <div className="asset-row-actions">
                  <button
                    type="button"
                    className="button ghost asset-apply-button"
                    disabled={!canApply || missing}
                    title={
                      missing
                        ? 'This asset file is missing; re-import it first'
                        : canApply
                          ? 'Set the selected media node’s source to this asset'
                          : 'Select an image, video or audio node to apply an asset'
                    }
                    onClick={() => onApply(asset.path)}
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    className="button ghost asset-delete-button"
                    disabled={refs > 0}
                    title={refs > 0 ? `In use by ${refs} reference${refs === 1 ? '' : 's'} — remove those first` : 'Remove asset from project'}
                    onClick={() => onDelete(asset.path)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
  if (bare) {
    return <div className="assets-panel">{content}</div>;
  }
  return (
    <CollapsibleSection
      id="assets"
      title="Assets"
      className="assets-panel"
      ariaLabel="Project assets"
      headerActions={
        <label className="button ghost page-add-button file-button">
          Import
          <input
            type="file"
            multiple
            aria-label="Import asset files"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              if (files.length > 0) onImport(files);
              event.target.value = '';
            }}
          />
        </label>
      }
    >
      {content}
    </CollapsibleSection>
  );
}
