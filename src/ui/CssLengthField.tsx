import { useEffect, useRef, useState } from 'react';
import {
  cssLengthUnits,
  formatCssLength,
  parseCssLength,
} from '../core/properties';
import type { PropertyDef } from '../core/types';

interface CssLengthFieldProps {
  id: string;
  property: PropertyDef;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

/**
 * Numeric amount + unit picker for simple CSS lengths. The amount keeps its
 * raw text while focused so partial entries survive; committed values update
 * the document live and the unit select edits the same draft.
 */
export function CssLengthField({ id, property, value, disabled, onChange }: CssLengthFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const lastValueRef = useRef(value);
  /** Committed value when editing began, restored by Escape. */
  const focusValueRef = useRef(value);
  const parsed = parseCssLength(value);
  // External value changes (breakpoint switch, undo, unit swap elsewhere)
  // replace the local draft; self-originated edits match its numeric text.
  useEffect(() => {
    if (lastValueRef.current === value) return;
    lastValueRef.current = value;
    const nextAmount = parseCssLength(value).amount;
    setDraft((current) => {
      if (current === null) return null;
      const draftAmount = /^(-?\d*\.?\d*)/.exec(current.trim())?.[1] ?? current;
      return draftAmount === nextAmount ? current : null;
    });
  }, [value]);
  const { units, keywords } = cssLengthUnits(property);
  const currentUnit = parsed.unit;
  const unitOptions = [
    ...keywords,
    ...units,
    ...(keywords.includes(currentUnit) || units.includes(currentUnit) ? [] : [currentUnit]),
  ];
  const amount = draft ?? parsed.amount;

  const commit = (text: string, unit: string) => {
    const trimmed = text.trim();
    // Tolerate a pasted/typed full length ("18px"): keep the typed unit.
    const match = trimmed.match(/^(-?\d*\.?\d*)([a-z%]*)$/i);
    if (!match) return;
    let [, numberText, typedUnit] = match;
    // "12." is an intermediate while typing "12.5" - never write "12.px".
    if (numberText.endsWith('.')) numberText = numberText.slice(0, -1);
    if (numberText === '' || numberText === '-' || numberText === '.') return;
    onChange(formatCssLength(numberText, typedUnit || unit));
  };

  return (
    <div className="css-length-field">
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={amount}
        placeholder={parsed.keyword ? parsed.unit : '0'}
        disabled={disabled || parsed.keyword}
        aria-label={property.label}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          commit(next, currentUnit);
        }}
        onFocus={() => {
          focusValueRef.current = value;
        }}
        onBlur={() => {
          if (cancelledRef.current) {
            cancelledRef.current = false;
            setDraft(null);
            return;
          }
          if (draft !== null) {
            commit(draft, currentUnit);
            setDraft(null);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') {
            cancelledRef.current = true;
            setDraft(null);
            // Live edits already reached the document: put the original back.
            if (focusValueRef.current !== value) onChange(focusValueRef.current);
            event.currentTarget.blur();
          }
        }}
      />
      <select
        aria-label={`${property.label} unit`}
        value={currentUnit}
        disabled={disabled}
        onChange={(event) => {
          const unit = event.target.value;
          const nextAmount = draft ?? parsed.amount;
          setDraft(null);
          onChange(formatCssLength(nextAmount || '0', unit));
        }}
      >
        {unitOptions.map((unit) => (
          <option key={unit} value={unit}>
            {unit}
          </option>
        ))}
      </select>
    </div>
  );
}
