import { useEffect, useRef, useState } from 'react';

export interface NumberFieldProps {
  id?: string;
  /** Committed value; undefined shows an empty field. */
  value: number | undefined;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** Increment for arrow keys and snapping on commit. */
  step?: number;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

function clamp(value: number, min?: number, max?: number): number {
  let next = value;
  if (min !== undefined && next < min) next = min;
  if (max !== undefined && next > max) next = max;
  return next;
}

function snap(value: number, min: number | undefined, step: number | undefined): number {
  if (step === undefined || step <= 0) return value;
  const base = min ?? 0;
  const snapped = Math.round((value - base) / step) * step + base;
  // Kill float noise from fractional steps (0.1 + 0.2 style).
  return Number(snapped.toFixed(6));
}

function parseNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Numeric text field that keeps the raw text while editing and commits on
 * blur/Enter. Controlled number inputs that round-trip every keystroke through
 * `Number()` make multi-digit entry hostile: clearing snaps to 0, a trailing
 * "." or "-" is dropped, and clamped values fight the cursor. The draft text
 * here is owned locally, so intermediate states survive, while valid values
 * still update the document live.
 */
export function NumberField({
  id,
  value,
  onChange,
  min,
  max,
  step,
  disabled,
  placeholder,
  ariaLabel,
  className,
}: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const lastValueRef = useRef(value);
  /** Committed value when editing began, restored by Escape. */
  const focusValueRef = useRef<number | undefined>(undefined);
  const shown = value === undefined || Number.isNaN(value) ? '' : String(value);
  const text = draft ?? shown;

  // An external value change (breakpoint switch, undo, token swap) wins over
  // the local draft. Our own live edits are recognised because the draft
  // already parses to the new value; out-of-range drafts stay editable.
  useEffect(() => {
    if (lastValueRef.current === value) return;
    lastValueRef.current = value;
    setDraft((current) => {
      if (current === null) return null;
      const parsed = parseNumber(current);
      if (parsed === null) return current;
      if ((min !== undefined && parsed < min) || (max !== undefined && parsed > max)) return current;
      return parsed === value ? current : null;
    });
  }, [value, min, max]);

  const handleChange = (raw: string) => {
    setDraft(raw);
    const parsed = parseNumber(raw);
    if (parsed === null) return; // Intermediate text ("", "-", "1.", "1e").
    // Live-update only inside the range; out-of-range input waits for commit.
    if ((min !== undefined && parsed < min) || (max !== undefined && parsed > max)) return;
    if (parsed !== value) onChange(parsed);
  };

  const commit = () => {
    if (draft === null) return;
    const parsed = parseNumber(draft);
    setDraft(null);
    if (parsed === null) return;
    const next = clamp(snap(parsed, min, step), min, max);
    if (next !== value) onChange(next);
  };

  const nudge = (direction: 1 | -1, factor: number) => {
    const current = parseNumber(text) ?? value ?? min ?? 0;
    const next = clamp(snap(current + direction * (step ?? 1) * factor, min, step), min, max);
    setDraft(null);
    if (next !== value) onChange(next);
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      className={className}
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(event) => handleChange(event.target.value)}
      onFocus={() => {
        focusValueRef.current = value;
      }}
      onBlur={() => {
        if (cancelledRef.current) {
          cancelledRef.current = false;
          setDraft(null);
          return;
        }
        commit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          cancelledRef.current = true;
          setDraft(null);
          // Live edits already reached the document: put the original back.
          if (focusValueRef.current !== undefined && focusValueRef.current !== value) {
            onChange(focusValueRef.current);
          }
          event.currentTarget.blur();
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault();
          nudge(event.key === 'ArrowUp' ? 1 : -1, event.shiftKey ? 10 : 1);
        }
      }}
    />
  );
}
