import { AlignGrid } from './AlignGrid';
import { ARRANGE_GROUPS, arrangeActionsFor, type ArrangeCommand } from './arrange-catalog';

interface ArrangeControlsProps {
  onCommand: (command: ArrangeCommand) => void;
  /** Tighter icon grid for the right-click menu. */
  compact?: boolean;
}

/** Icon grid of quick align/expand/layout commands (inspector + context menu). */
export function ArrangeControls({ onCommand, compact = false }: ArrangeControlsProps) {
  return (
    <div className={`arrange-controls${compact ? ' is-compact' : ''}`}>
      {ARRANGE_GROUPS.map((group) => (
        <div key={group.id} className="arrange-group" role="group" aria-label={group.label}>
          <span className="arrange-group-label">{group.label}</span>
          {group.id === 'align' ? (
            <AlignGrid compact={compact} onPick={(cell) => onCommand(`align-${cell}`)} />
          ) : (
            <div className="arrange-grid">
              {arrangeActionsFor(group.id).map((action) => (
                <button
                  key={action.command}
                  type="button"
                  className="arrange-button"
                  title={action.label}
                  aria-label={action.label}
                  onClick={() => onCommand(action.command)}
                >
                  <span aria-hidden>{action.icon}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
