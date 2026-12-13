import type { ReactNode } from 'react';
import { enumOptions, placeholderFor, rangeOptions } from '../core/properties';
import { findToken, formatPropertyValue, isTokenRef, tokenRef } from '../core/tokens';
import { PropertyHint, PropertyUsage, type PropertyDef, type TokenGroup } from '../core/types';

interface InspectorFieldProps {
  property: PropertyDef;
  value: unknown;
  onChange: (value: unknown) => void;
  /** Override status shown under the control, e.g. "Overridden here". */
  badgeText?: string;
  badgeTone?: 'accent' | 'muted';
  /** When set, a Reset button clears the override at the active breakpoint. */
  onReset?: () => void;
  /** Project token groups; eligible fields get a Raw/Token picker (SPEC-0002 Q3). */
  tokenGroups?: readonly TokenGroup[];
}

/**
 * Token binding applies to string/color/CssLength fields only (SPEC-0002
 * Q3); number/enum/boolean fields stay raw-only.
 */
export function isTokenEligible(property: PropertyDef): boolean {
  return (
    property.type === 'string' ||
    property.type === 'color' ||
    property.hint === PropertyHint.CssLength
  );
}

/** One Godot-style property row: label + widget chosen from type/hint. */
export function InspectorField({ property, value, onChange, badgeText, badgeTone, onReset, tokenGroups }: InspectorFieldProps) {
  const id = `prop-${property.name}`;
  const disabled =
    property.usage !== undefined && (property.usage & PropertyUsage.ReadOnly) !== 0;
  const tokenBound = isTokenRef(value);
  const boundToken = tokenBound && tokenGroups ? findToken(tokenGroups, value.token) : undefined;
  const displayValue = tokenBound ? formatPropertyValue(value) : value;
  const tokenEligible = !disabled && Boolean(tokenGroups) && isTokenEligible(property);

  let control: ReactNode;

  if (tokenBound) {
    // The widget can't edit a var(); the picker below is how you detach.
    control = (
      <span className="token-bound-value" id={id}>
        {boundToken ? `${boundToken.name} · ` : ''}
        <code>{formatPropertyValue(value)}</code>
      </span>
    );
  } else {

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
              aria-label={`${property.label} slider`}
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
  }

  const showReset = Boolean(onReset) && !disabled;
  return (
    <div className="field" title={property.tooltip}>
      <label className="field-label" htmlFor={tokenBound ? undefined : id}>
        {property.label}
        {badgeText && <span className="sr-only">, {badgeText}</span>}
      </label>
      <div className="field-control">
        {tokenEligible && tokenGroups && (
          <select
            className="token-picker"
            aria-label={`Value source for ${property.label}`}
            value={tokenBound ? value.token : '__raw__'}
            onChange={(event) => {
              const choice = event.target.value;
              if (choice === '__raw__') {
                // Detach to the token's current value so appearance persists.
                const fallback = boundToken?.value ?? (property.type === 'color' ? '#000000' : '');
                onChange(fallback);
              } else {
                onChange(tokenRef(choice));
              }
            }}
          >
            <option value="__raw__">Raw value</option>
            {tokenGroups
              .filter((group) => group.tokens.length > 0)
              .map((group) => (
                <optgroup key={group.id} label={group.name}>
                  {group.tokens.map((token) => (
                    <option key={token.id} value={token.id}>
                      {token.name} ({token.id})
                    </option>
                  ))}
                </optgroup>
              ))}
            {tokenBound && !boundToken && <option value={value.token}>{value.token} (missing)</option>}
          </select>
        )}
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
