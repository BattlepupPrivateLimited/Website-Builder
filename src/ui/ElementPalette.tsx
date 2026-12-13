import { nodeDefsByCategory } from '../core/registry';

interface ElementPaletteProps {
  onAdd: (type: string) => void;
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

export function ElementPalette({ onAdd }: ElementPaletteProps) {
  // The page root is the canvas itself, so it is never offered as a new element;
  // other Structure landmarks (header, nav, main, …) are. Component instances
  // are inserted from the Components panel, not the palette (SPEC-0002).
  const groups = nodeDefsByCategory()
    .map((group) => ({
      category: group.category,
      defs: group.defs.filter((def) => def.type !== 'page' && def.type !== 'component'),
    }))
    .filter((group) => group.defs.length > 0);

  return (
    <section className="panel-section palette">
      <h2 className="panel-title">Elements</h2>
      {groups.map((group) => (
        <div key={group.category} className="palette-group">
          <h3 className="palette-category">{group.category}</h3>
          <div className="palette-grid">
            {group.defs.map((def) => (
              <button
                key={def.type}
                className="palette-item"
                onClick={() => onAdd(def.type)}
                title={def.description}
              >
                <span className="palette-glyph">{categoryGlyph(def.category)}</span>
                <span className="palette-label">{def.label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
