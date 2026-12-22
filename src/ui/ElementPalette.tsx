import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { nodeDefsByCategory, resolveNodeDef } from '../core/registry';
import { isPseudoType, type NodeDef } from '../core/types';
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
  /** Focus the search box on mount (the add-element popover opens for searching). */
  autoFocusSearch?: boolean;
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

/** Deterministic per-element hue (owner, post-M6): every element type gets its own colour. */
export function elementHue(type: string): number {
  let hash = 0;
  for (let i = 0; i < type.length; i += 1) {
    hash = (hash * 31 + type.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

/** Colour for an element type at a given lightness (palette chips vs hierarchy glyphs). */
export function elementTint(type: string, lightness: number): string {
  return `hsl(${elementHue(type)} 45% ${lightness}%)`;
}

/** Palette chip background for an element type. */
export function elementColor(type: string): string {
  return elementTint(type, 38);
}

/**
 * Elements that cannot be dragged straight onto the page root: context-bound
 * defs with hard parent rules (li, option, figcaption, table parts) plus the
 * component slot placeholder. The palette groups these separately with a
 * warning so the constraint is visible before the drag (owner, post-M6).
 */
export function isContextBound(def: NodeDef): boolean {
  return (def.allowedParentTypes?.length ?? 0) > 0 || def.type === 'component-slot';
}

export function ElementPalette({ onAdd, onAddPreset, onDragStart, autoFocusSearch = false }: ElementPaletteProps) {
  const [query, setQuery] = useState('');
  // Keyboard cursor for the result list: null until the user presses an arrow,
  // so nothing looks pre-selected for mouse users.
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocusSearch) searchRef.current?.focus();
  }, [autoFocusSearch]);
  // The page root is the canvas itself, so it is never offered as a new element;
  // other Structure landmarks (header, nav, main, …) are. Component instances
  // are inserted from the Components panel, not the palette (SPEC-0002).
  // Pseudo nodes are enabled from the inspector, never dragged in (M6 #42).
  const needle = query.trim().toLowerCase();
  const matches = (label: string, ...extra: string[]) =>
    !needle || [label, ...extra].join(' ').toLowerCase().includes(needle);
  const allDefs = nodeDefsByCategory().flatMap((group) => group.defs);
  const contextBoundDefs = allDefs.filter(
    (def) =>
      def.type !== 'page' &&
      def.type !== 'component' &&
      !isPseudoType(def.type) &&
      isContextBound(def) &&
      matches(def.label, def.type, def.category, def.description ?? ''),
  );
  const groups = nodeDefsByCategory()
    .map((group) => ({
      category: group.category,
      defs: group.defs.filter(
        (def) =>
          def.type !== 'page' &&
          def.type !== 'component' &&
          !isPseudoType(def.type) &&
          !isContextBound(def) &&
          matches(def.label, def.type, def.category, def.description ?? ''),
      ),
    }))
    .filter((group) => group.defs.length > 0);
  const presetKinds = PRESET_KINDS.filter((kind) => matches(PRESET_LABELS[kind], kind));

  // Flat result order mirrors what is rendered, so arrow keys and Enter can
  // address items without reaching into the DOM.
  const results: { key: string; run: () => void }[] = [
    ...(onAddPreset
      ? presetKinds.map((kind) => ({ key: `preset:${kind}`, run: () => onAddPreset(kind) }))
      : []),
    ...groups.flatMap((group) => group.defs.map((def) => ({ key: def.type, run: () => onAdd(def.type) }))),
    ...contextBoundDefs.map((def) => ({ key: def.type, run: () => onAdd(def.type) })),
  ];
  const resultIndex = new Map(results.map((result, index) => [result.key, index]));
  const activeClass = (key: string) =>
    resultIndex.get(key) === activeIndex ? ' is-active' : '';
  const activeId = (key: string) => {
    const index = resultIndex.get(key);
    return index !== undefined ? `palette-result-${index}` : undefined;
  };

  useEffect(() => setActiveIndex(null), [query]);
  useEffect(() => {
    if (activeIndex === null) return;
    document.getElementById(`palette-result-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && query !== '') {
      // First Escape clears the filter; a second one closes the popover.
      event.preventDefault();
      event.stopPropagation();
      setQuery('');
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (results.length === 0) return;
      event.preventDefault();
      const down = event.key === 'ArrowDown';
      setActiveIndex((current) => {
        if (current === null) return down ? 0 : results.length - 1;
        return down
          ? Math.min(results.length - 1, current + 1)
          : Math.max(0, current - 1);
      });
      return;
    }
    if (event.key === 'Enter') {
      const target = results[activeIndex ?? 0];
      if (!target) return;
      event.preventDefault();
      target.run();
    }
  };

  return (
    <CollapsibleSection id="elements" title="Elements" className="palette">
      <div className="hierarchy-search palette-search">
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleSearchKeyDown}
          placeholder="Search elements…"
          aria-label="Search elements"
        />
        {query && (
          <button
            type="button"
            className="hierarchy-search-clear"
            aria-label="Clear element search"
            onClick={() => {
              setQuery('');
              searchRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
      </div>
      {onAddPreset && presetKinds.length > 0 && (
        <div className="palette-group">
          <h3 className="palette-category">Presets</h3>
          <div className="palette-grid">
            {presetKinds.map((kind) => (
              <button
                key={kind}
                id={activeId(`preset:${kind}`)}
                className={`palette-item${activeClass(`preset:${kind}`)}`}
                draggable={false}
                onDragStart={(event) => event.preventDefault()}
                onClick={() => onAddPreset(kind)}
                title={`Insert the ${PRESET_LABELS[kind]} preset (plain editable nodes)`}
              >
                <span className="palette-glyph" aria-hidden style={{ backgroundColor: elementColor(`preset:${kind}`) }}>
                  ▣
                </span>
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
                id={activeId(def.type)}
                className={`palette-item${activeClass(def.type)}`}
                draggable={false}
                onDragStart={(event) => event.preventDefault()}
                onClick={() => onAdd(def.type)}
                onPointerDown={(event) => onDragStart?.(def.type, event)}
                title={def.description}
              >
                <span className="palette-glyph" aria-hidden style={{ backgroundColor: elementColor(def.type) }}>
                  {categoryGlyph(def.category)}
                </span>
                <span className="palette-label">{def.label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {needle && groups.length === 0 && contextBoundDefs.length === 0 && presetKinds.length === 0 && (
        <p className="panel-hint">No matching elements.</p>
      )}
      {contextBoundDefs.length > 0 && (
        <div className="palette-group palette-context-bound">
          <h3 className="palette-category">⚠ Needs a parent</h3>
          <p className="palette-hint">
            These only fit inside specific parents (lists, tables, dropdowns, figures): drop them on a
            matching element, or select the parent first and click to add.
          </p>
          <div className="palette-grid">
            {contextBoundDefs.map((def) => {
              const parents = (def.allowedParentTypes ?? [])
                .map((t) => resolveNodeDef(t).label)
                .join(' or ');
              return (
                <button
                  key={def.type}
                  id={activeId(def.type)}
                  className={`palette-item is-context-bound${activeClass(def.type)}`}
                  draggable={false}
                  onDragStart={(event) => event.preventDefault()}
                  onClick={() => onAdd(def.type)}
                  onPointerDown={(event) => onDragStart?.(def.type, event)}
                  title={
                    def.type === 'component-slot'
                      ? 'Slot placeholders only work inside component definitions.'
                      : `Only inside ${parents}. ${def.description ?? ''}`
                  }
                >
                  <span className="palette-glyph" aria-hidden style={{ backgroundColor: elementColor(def.type) }}>
                    {categoryGlyph(def.category)}
                  </span>
                  <span className="palette-label">{def.label}</span>
                  <span className="palette-warn" aria-hidden>
                    ⚠
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </CollapsibleSection>
  );
}
