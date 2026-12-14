import type { PointerEvent as ReactPointerEvent } from 'react';
import { nodeDefsByCategory } from '../core/registry';
import { isPseudoType } from '../core/types';
import { PRESET_KINDS, PRESET_LABELS, type PresetKind } from '../elements/presets';
import { CollapsibleSection } from './CollapsibleSection';

interface ElementPaletteProps {
  onAdd: (type: string) => void;
  /** Insert a composite preset (M6 #43). */
  onAddPreset?: (kind: PresetKind) => void;
  /**
   * Palette drag-out (M6 #39): pointerdown begins a potential drag in App
   * (click-add still works when the pointer never crosses the threshold).
   */
  onDragStart?: (type: string, event: ReactPointerEvent) => void;
}

const CATEGORY_GLYPHS: Record<string, string> = {
  Structure: '▦',
  Layout: '▭',
  Text: 'T',
  Media: '◉',
  Actions: '⬒',
  Forms: '✎',
  Tables: '▤',
  Components: '⬣',
};

export function categoryGlyph(category: string): string {
  return CATEGORY_GLYPHS[category] ?? '◇';
}

export function ElementPalette({ onAdd, onAddPreset, onDragStart }: ElementPaletteProps) {
  // The page root is the canvas itself, so it is never offered as a new element;
  // other Structure landmarks (header, nav, main, …) are. Component instances
  // are inserted from the Components panel, not the palette (SPEC-0002).
  // Pseudo nodes are enabled from the inspector, never dragged in (M6 #42).
  const groups = nodeDefsByCategory()
    .map((group) => ({
      category: group.category,
      defs: group.defs.filter(
        (def) => def.type !== 'page' && def.type !== 'component' && !isPseudoType(def.type),
      ),
    }))
    .filter((group) => group.defs.length > 0);

  return (
    <CollapsibleSection id="elements" title="Elements" className="palette">
      {onAddPreset && (
        <div className="palette-group">
          <h3 className="palette-category">Presets</h3>
          <div className="palette-grid">
            {PRESET_KINDS.map((kind) => (
              <button
                key={kind}
                className="palette-item"
                onClick={() => onAddPreset(kind)}
                title={`Insert the ${PRESET_LABELS[kind]} preset (plain editable nodes)`}
              >
                <span className="palette-glyph">▣</span>
                <span className="palette-label">{PRESET_LABELS[kind]}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {groups.map((group) => (
        <div key={group.category} className="palette-group">
          <h3 className="palette-category">{group.category}</h3>
          <div className="palette-grid">
            {group.defs.map((def) => (
              <button
                key={def.type}
                className="palette-item"
                onClick={() => onAdd(def.type)}
                onPointerDown={(event) => onDragStart?.(def.type, event)}
                title={def.description}
              >
                <span className="palette-glyph">{categoryGlyph(def.category)}</span>
                <span className="palette-label">{def.label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </CollapsibleSection>
  );
}
