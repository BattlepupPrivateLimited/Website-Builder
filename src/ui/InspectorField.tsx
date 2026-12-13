import type { ReactNode } from 'react';
import { enumOptions, placeholderFor, rangeOptions } from '../core/properties';
import { formatPropertyValue, isTokenRef } from '../core/tokens';
import { PropertyHint, PropertyUsage, type PropertyDef } from '../core/types';

interface InspectorFieldProps {
  property: PropertyDef;
  value: unknown;
  onChange: (value: unknown) => void;
  /** Override status shown under the control, e.g. "Overridden here". */
  badgeText?: string;
  badgeTone?: 'accent' | 'muted';
  /** When set, a Reset button clears the override at the active breakpoint. */
  onReset?: () => void;
}

/** One Godot-style property row: label + widget chosen from type/hint. */
export function InspectorField({ property, value, onChange, badgeText, badgeTone, onReset }: InspectorFieldProps) {
  const id = `prop-${property.name}`;
  const disabled =
    property.usage !== undefined && (property.usage & PropertyUsage.ReadOnly) !== 0;
  const displayValue = isTokenRef(value) ? formatPropertyValue(value) : value;

  let control: ReactNode;

  switch (property.type) {
    case 'enum': {
      const options = enumOptions(property.hintString);
      control = (
        <select
          id={id}
          value={String(displayValue ?? '')}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
      break;
    }

    case 'color':
      control = (
        <div className="color-field">
          <input
            id={id}
            type="color"
            value={String(displayValue ?? '#000000')}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
          />
          <span className="color-value">{String(displayValue ?? '')}</span>
        </div>
      );
      break;

    case 'number': {
      if (property.hint === PropertyHint.Range) {
        const range = rangeOptions(property.hintString);
        control = (
          <div className="range-field">
            <input
              type="range"
              min={range.min}
              max={range.max}
              step={range.step}
              value={Number(value ?? range.min)}
              disabled={disabled}
              onChange={(event) => onChange(Number(event.target.value))}
            />
            <input
              id={id}
              type="number"
              min={range.min}
              max={range.max}
              step={range.step}
              value={Number(value ?? range.min)}
              disabled={disabled}
              onChange={(event) => onChange(Number(event.target.value))}
            />
          </div>
        );
      } else {
        control = (
          <input
            id={id}
            type="number"
            value={Number(value ?? 0)}
            disabled={disabled}
            onChange={(event) => onChange(Number(event.target.value))}
          />
        );
      }
      break;
    }

    case 'boolean':
      control = (
        <input
          id={id}
          type="checkbox"
          className="toggle"
          checked={Boolean(value)}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
      );
      break;

    case 'text':
      control = (
        <textarea
          id={id}
          rows={4}
          value={String(displayValue ?? '')}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      );
      break;

    default:
      control = (
        <input
          id={id}
          type="text"
          value={String(displayValue ?? '')}
          placeholder={placeholderFor(property)}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      );
  }

  const showReset = Boolean(onReset) && !disabled;
  return (
    <div className="field" title={property.tooltip}>
      <label className="field-label" htmlFor={id}>
        {property.label}
        {badgeText && <span className="sr-only">, {badgeText}</span>}
      </label>
      <div className="field-control">
        {control}
        {(badgeText || showReset) && (
          <div className="field-badge-row">
            {badgeText && (
              <span className={`field-badge is-${badgeTone ?? 'muted'}`}>{badgeText}</span>
            )}
            {showReset && (
              <button
                type="button"
                className="field-reset"
                aria-label={`Reset ${property.label} override`}
                onClick={() => {
                  onReset?.();
                  // The button unmounts after a reset; land focus on the control.
                  document.getElementById(id)?.focus();
                }}
              >
                Reset
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
