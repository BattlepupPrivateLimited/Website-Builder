import { ALIGN_CELLS, type AlignCell } from './arrange-catalog';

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

type AnchorCell =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'center-left'
  | 'center'
  | 'center-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

/** 3×3 anchor picker cells; `align` is the matching mark class (middle-*). */
const ANCHOR_CELLS: { anchor: AnchorCell; label: string; align: AlignCell }[] = [
  { anchor: 'top-left', label: 'Anchor top left', align: 'top-left' },
  { anchor: 'top-center', label: 'Anchor top center', align: 'top-center' },
  { anchor: 'top-right', label: 'Anchor top right', align: 'top-right' },
  { anchor: 'center-left', label: 'Anchor middle left', align: 'middle-left' },
  { anchor: 'center', label: 'Anchor center', align: 'middle-center' },
  { anchor: 'center-right', label: 'Anchor middle right', align: 'middle-right' },
  { anchor: 'bottom-left', label: 'Anchor bottom left', align: 'bottom-left' },
  { anchor: 'bottom-center', label: 'Anchor bottom center', align: 'bottom-center' },
  { anchor: 'bottom-right', label: 'Anchor bottom right', align: 'bottom-right' },
];

/**
 * 3×3 anchor picker for Position & order (SPEC-0006 R15): same mark grid as
 * AlignGrid, plus None / Stretch presets. Picking writes the `anchor` prop.
 */
export function AnchorGrid({
  value,
  onPick,
}: {
  value: string;
  onPick: (anchor: string) => void;
}) {
  return (
    <div className="anchor-grid-wrap">
      <div className="arrange-align-grid" role="group" aria-label="Anchor">
        {ANCHOR_CELLS.map(({ anchor, label, align }) => {
          const [vertical, horizontal] = align.split('-');
          return (
            <button
              key={anchor}
              type="button"
              className="arrange-button"
              title={label}
              aria-label={label}
              aria-pressed={value === anchor}
              onClick={() => onPick(anchor)}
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
      <div className="anchor-grid-presets" role="group" aria-label="Anchor presets">
        <button
          type="button"
          className="anchor-preset-button"
          aria-pressed={value === '' || value === 'none'}
          onClick={() => onPick('')}
        >
          None
        </button>
        <button
          type="button"
          className="anchor-preset-button"
          aria-pressed={value === 'stretch'}
          onClick={() => onPick('stretch')}
        >
          Stretch
        </button>
      </div>
    </div>
  );
}
