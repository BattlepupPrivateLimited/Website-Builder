import { ALIGN_CELLS, type AlignCell } from './arrange';

interface AlignGridProps {
  onPick: (cell: AlignCell) => void;
  /** Tighter buttons for the right-click menu. */
  compact?: boolean;
}

/**
 * 3×3 alignment picker shared by the Arrange section and Position & order.
 * Every button carries its accessible name and a hover tooltip; the mark
 * shows where the item lands inside its parent.
 */
export function AlignGrid({ onPick, compact = false }: AlignGridProps) {
  return (
    <div className={`arrange-align-grid${compact ? ' is-compact' : ''}`}>
      {ALIGN_CELLS.map(({ cell, label }) => {
        const [vertical, horizontal] = cell.split('-');
        return (
          <button
            key={cell}
            type="button"
            className="arrange-button"
            title={label}
            aria-label={label}
            onClick={() => onPick(cell)}
          >
            <span
              className="arrange-align-mark"
              aria-hidden
              data-v={vertical}
              data-h={horizontal}
            />
          </button>
        );
      })}
    </div>
  );
}
