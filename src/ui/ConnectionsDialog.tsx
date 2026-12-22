import type { ConnectionRow } from '../core/connections';
import { useDialogFocus } from './useDialogFocus';

interface ConnectionsDialogProps {
  rows: readonly ConnectionRow[];
  onClose: () => void;
  onJump: (nodeId: string) => void;
  onRemove: (sourceId: string, actionId: string) => void;
}

/**
 * Page-wide connections overview (SPEC-0008 parity G4): every node action as
 * source —trigger→ kind→ target, with jump-to-source and disconnect.
 */
export function ConnectionsDialog({ rows, onClose, onJump, onRemove }: ConnectionsDialogProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose);
  return (
    <div
      className="dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="settings-dialog connections-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Connections"
      >
        <div className="settings-dialog-header">
          <h2>Connections</h2>
          <button type="button" className="button ghost" aria-label="Close connections" data-autofocus onClick={onClose}>
            ×
          </button>
        </div>
        {rows.length === 0 ? (
          <p className="panel-hint">No connections on this page yet. Add an action in the inspector’s Interactions group.</p>
        ) : (
          <ul className="connections-list">
            {rows.map((row) => (
              <li key={row.actionId} className="connection-item">
                <button
                  type="button"
                  className="token-usage-row"
                  title={`Jump to ${row.sourceName}`}
                  onClick={() => onJump(row.sourceId)}
                >
                  <span className="token-usage-node">{row.sourceName}</span>
                  <span className="token-usage-prop">
                    {row.trigger} → {row.kind} →
                  </span>
                  <span className="token-usage-layer">{row.targetLabel}</span>
                </button>
                <button
                  type="button"
                  className="button ghost"
                  aria-label={`Disconnect ${row.kind} from ${row.sourceName}`}
                  onClick={() => onRemove(row.sourceId, row.actionId)}
                >
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
