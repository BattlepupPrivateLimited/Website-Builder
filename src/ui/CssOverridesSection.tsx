import { useId, useState } from 'react';
import {
  COMMON_OVERRIDE_PROPERTIES,
  cssOverrideName,
  cssValueKind,
  cssValueOptions,
  isCssOverrideKey,
  isValidCssOverrideValue,
  isValidCssPropertyName,
  overridableDeclarations,
} from '../core/css-overrides';
import type { NodeDef, PropertyValue } from '../core/types';

interface CssOverridesSectionProps {
  def: NodeDef;
  /** Effective props at the active scope (overrides are ordinary props). */
  props: Record<string, PropertyValue>;
  /** Write one override prop (`css:<name>`). */
  onChange: (key: string, value: string) => void;
  /** Remove one override prop at the active scope. */
  onRemove: (key: string) => void;
}

interface OverrideRow {
  key: string;
  property: string;
  value: string;
}

/**
 * Typed CSS overrides: one row per `css:<property>` prop with a value editor
 * chosen from the declaration (colour swatch, number, keyword suggestions).
 * Abstractions that write the same declaration are disabled by the Inspector,
 * so this is the single explicit escape hatch of the Godot-style control layer.
 */
export function CssOverridesSection({ def, props, onChange, onRemove }: CssOverridesSectionProps) {
  const [customName, setCustomName] = useState('');
  const customInputId = useId();

  const rows: OverrideRow[] = Object.keys(props)
    .filter(isCssOverrideKey)
    .map((key) => ({
      key,
      property: cssOverrideName(key),
      value: typeof props[key] === 'string' ? String(props[key]) : '',
    }));

  const used = new Set(rows.map((row) => row.property));
  const catalog = [...new Set([...overridableDeclarations(def), ...COMMON_OVERRIDE_PROPERTIES])]
    .filter((property) => !used.has(property))
    .sort();

  const addOverride = (property: string) => {
    const name = property.trim();
    if (!isValidCssPropertyName(name) || used.has(name)) return;
    onChange(`css:${name}`, '');
  };

  return (
    <div className="css-overrides">
      <p className="panel-hint">
        Pin a CSS declaration by hand. An override disables the controls above that write the same
        declaration; it applies last on canvas and in export.
      </p>

      {rows.length === 0 && <p className="panel-hint">No overrides. The controls above are unblocked.</p>}

      {rows.map((row) => (
        <CssOverrideRow
          key={row.key}
          row={row}
          onChange={(value) => onChange(row.key, value)}
          onRemove={() => onRemove(row.key)}
        />
      ))}

      <div className="css-override-add">
        <select
          aria-label="Add CSS override"
          value=""
          onChange={(event) => {
            if (event.target.value) addOverride(event.target.value);
          }}
        >
          <option value="">＋ Add CSS override…</option>
          {catalog.map((property) => (
            <option key={property} value={property}>
              {property}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor={customInputId}>
          Custom CSS property name
        </label>
        <input
          id={customInputId}
          type="text"
          placeholder="custom-property"
          value={customName}
          onChange={(event) => setCustomName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            addOverride(customName);
            setCustomName('');
          }}
        />
        <button
          type="button"
          className="button ghost"
          disabled={!isValidCssPropertyName(customName)}
          onClick={() => {
            addOverride(customName);
            setCustomName('');
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}

function CssOverrideRow({
  row,
  onChange,
  onRemove,
}: {
  row: OverrideRow;
  onChange: (value: string) => void;
  onRemove: () => void;
}) {
  const kind = cssValueKind(row.property);
  const options = cssValueOptions(row.property);
  const datalistId = `css-values-${row.property.replace(/[^a-z0-9-]/gi, '-')}`;
  const invalid = row.value !== '' && !isValidCssOverrideValue(row.value);

  return (
    <div className="css-override-row">
      <code className="css-override-name">{row.property}</code>
      <div className="css-override-value">
        {kind === 'color' && /^#[0-9a-f]{6}$/i.test(row.value) && (
          <input
            type="color"
            aria-label={`${row.property} colour swatch`}
            value={row.value}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
        {kind === 'number' ? (
          <input
            type="number"
            step="any"
            aria-label={`${row.property} override value`}
            value={row.value}
            onChange={(event) => onChange(event.target.value)}
          />
        ) : (
          <>
            <input
              type="text"
              aria-label={`${row.property} override value`}
              aria-invalid={invalid || undefined}
              list={options.length > 0 ? datalistId : undefined}
              placeholder={kind === 'length' ? '16px · 50% · auto' : kind === 'color' ? '#000000 · none' : 'value'}
              value={row.value}
              onChange={(event) => onChange(event.target.value)}
            />
            {options.length > 0 && (
              <datalist id={datalistId}>
                {options.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            )}
          </>
        )}
        <button
          type="button"
          className="button ghost css-override-remove"
          aria-label={`Remove ${row.property} override`}
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
      {invalid && (
        <p className="field-error" role="alert">
          Values cannot contain ; {'{'} or {'}'}.
        </p>
      )}
    </div>
  );
}
