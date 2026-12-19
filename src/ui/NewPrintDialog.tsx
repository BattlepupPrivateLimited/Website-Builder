import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { assertValidPrintFormat, PRINT_MARGIN_OPTIONS, PRINT_PRESETS, printFormatLabel } from '../core/project';
import type { PrintFormat } from '../core/types';

interface NewPrintDialogProps {
  open: boolean;
  /** Prefill for Edit-format reuse (name field hidden in edit mode). */
  initial?: { name: string; format: PrintFormat };
  onSubmit: (name: string, format: PrintFormat) => void;
  onClose: () => void;
}

const MM_PER_INCH = 25.4;

function presetIdFor(format: PrintFormat): string {
  const preset = PRINT_PRESETS.find(
    (p) =>
      p.orientation === format.orientation &&
      Math.abs(p.widthMm - format.widthMm) < 0.05 &&
      Math.abs(p.heightMm - format.heightMm) < 0.05,
  );
  return preset?.id ?? 'custom';
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Create / edit a print design's sheet (SPEC-0007 R6): Canva-style preset
 * cards or a custom millimetre/inch size, safe-margin choice, live trim
 * summary. A real dialog with focus trap and Esc cancel — never
 * window.prompt (SPEC-0007 conflict register C2).
 */
export function NewPrintDialog({ open, initial, onSubmit, onClose }: NewPrintDialogProps) {
  const editMode = initial !== undefined;
  const [name, setName] = useState('Untitled flyer');
  const [presetId, setPresetId] = useState('a4-portrait');
  const [orientation, setOrientation] = useState<PrintFormat['orientation']>('portrait');
  const [customW, setCustomW] = useState('210');
  const [customH, setCustomH] = useState('297');
  const [unit, setUnit] = useState<'mm' | 'in'>('mm');
  const [marginMm, setMarginMm] = useState(10);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setName(initial.name);
      setPresetId(presetIdFor(initial.format));
      setOrientation(initial.format.orientation);
      setCustomW(String(initial.format.widthMm));
      setCustomH(String(initial.format.heightMm));
      setUnit('mm');
      setMarginMm(initial.format.marginMm);
    } else {
      setName('Untitled flyer');
      setPresetId('a4-portrait');
      setOrientation('portrait');
      setCustomW('210');
      setCustomH('297');
      setUnit('mm');
      setMarginMm(10);
    }
  }, [open, initial]);

  const format: PrintFormat | null = useMemo(() => {
    if (presetId !== 'custom') {
      const preset = PRINT_PRESETS.find((p) => p.id === presetId);
      if (!preset) return null;
      return { widthMm: preset.widthMm, heightMm: preset.heightMm, orientation: preset.orientation, marginMm };
    }
    const factor = unit === 'in' ? MM_PER_INCH : 1;
    const widthMm = round1(Number(customW) * factor);
    const heightMm = round1(Number(customH) * factor);
    if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm)) return null;
    return { widthMm, heightMm, orientation, marginMm };
  }, [presetId, customW, customH, unit, orientation, marginMm]);

  const validationError: string | null = useMemo(() => {
    if (!format) return 'Enter numeric width and height.';
    try {
      assertValidPrintFormat(format);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : 'Invalid print size.';
    }
  }, [format]);

  const summary = useMemo(() => {
    if (!format) return '';
    const label = printFormatLabel(format);
    const pxW = Math.round((format.widthMm * 96) / MM_PER_INCH);
    const pxH = Math.round((format.heightMm * 96) / MM_PER_INCH);
    return `${label} · trim ${format.widthMm}×${format.heightMm}mm · safe ${round1(format.widthMm - marginMm * 2)}×${round1(format.heightMm - marginMm * 2)}mm · ≈${pxW}×${pxH}px at 100%`;
  }, [format, marginMm]);

  if (!open) return null;

  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const submit = () => {
    if (!format || validationError) return;
    onSubmit(name.trim() || 'Untitled flyer', format);
  };

  return (
    <div
      className="dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="settings-dialog print-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={editMode ? 'Edit print format' : 'New print design'}
        onKeyDown={onDialogKeyDown}
      >
        <div className="settings-dialog-header">
          <h2>{editMode ? 'Edit print format' : 'New print design'}</h2>
          <button type="button" className="button ghost" aria-label="Close dialog" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="print-preset-grid" role="group" aria-label="Sheet size">
          {PRINT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`print-preset-card${presetId === preset.id ? ' is-selected' : ''}`}
              aria-pressed={presetId === preset.id}
              onClick={() => setPresetId(preset.id)}
            >
              <span
                className="print-preset-sheet"
                style={{
                  aspectRatio: `${preset.widthMm} / ${preset.heightMm}`,
                  width: preset.orientation === 'landscape' ? 44 : 32,
                }}
                aria-hidden
              />
              <span>{preset.label}</span>
            </button>
          ))}
          <button
            type="button"
            className={`print-preset-card${presetId === 'custom' ? ' is-selected' : ''}`}
            aria-pressed={presetId === 'custom'}
            onClick={() => setPresetId('custom')}
          >
            <span className="print-preset-sheet print-preset-sheet-custom" aria-hidden />
            <span>Custom…</span>
          </button>
        </div>

        {presetId === 'custom' && (
          <>
            <div className="token-field">
              <span className="token-field-label" id="print-orientation-label">Orientation</span>
              <span className="print-orientation-row" role="group" aria-labelledby="print-orientation-label">
                <button
                  type="button"
                  className={`button ghost${orientation === 'portrait' ? ' is-active-toggle' : ''}`}
                  aria-pressed={orientation === 'portrait'}
                  onClick={() => setOrientation('portrait')}
                >
                  Portrait
                </button>
                <button
                  type="button"
                  className={`button ghost${orientation === 'landscape' ? ' is-active-toggle' : ''}`}
                  aria-pressed={orientation === 'landscape'}
                  onClick={() => setOrientation('landscape')}
                >
                  Landscape
                </button>
              </span>
            </div>
            <div className="print-custom-size">
              <div className="token-field">
                <label htmlFor="print-custom-width">Width</label>
                <input
                  id="print-custom-width"
                  type="number"
                  inputMode="decimal"
                  value={customW}
                  onChange={(event) => setCustomW(event.target.value)}
                />
              </div>
              <div className="token-field">
                <label htmlFor="print-custom-height">Height</label>
                <input
                  id="print-custom-height"
                  type="number"
                  inputMode="decimal"
                  value={customH}
                  onChange={(event) => setCustomH(event.target.value)}
                />
              </div>
              <div className="token-field">
                <label htmlFor="print-custom-unit">Unit</label>
                <select
                  id="print-custom-unit"
                  value={unit}
                  onChange={(event) => setUnit(event.target.value === 'in' ? 'in' : 'mm')}
                >
                  <option value="mm">Millimetres (mm)</option>
                  <option value="in">Inches (in)</option>
                </select>
              </div>
            </div>
          </>
        )}

        <div className="token-field">
          <label htmlFor="print-margin">Safe margin</label>
          <select
            id="print-margin"
            value={marginMm}
            onChange={(event) => setMarginMm(Number(event.target.value))}
          >
            {PRINT_MARGIN_OPTIONS.map((margin) => (
              <option key={margin} value={margin}>
                {margin}mm{margin === 10 ? ' (recommended)' : ''}
              </option>
            ))}
          </select>
        </div>

        {!editMode && (
          <div className="token-field">
            <label htmlFor="print-name">Name</label>
            <input
              id="print-name"
              type="text"
              value={name}
              autoFocus
              onChange={(event) => setName(event.target.value)}
              placeholder="Untitled flyer"
            />
          </div>
        )}

        <p className="panel-hint" aria-live="polite">{summary}</p>
        {validationError && (
          <p className="field-error" role="alert">{validationError}</p>
        )}

        <div className="token-inspector-actions">
          <button type="button" className="button ghost" onClick={submit} disabled={validationError !== null}>
            {editMode ? 'Save format' : 'Create design'}
          </button>
          <button type="button" className="button ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
