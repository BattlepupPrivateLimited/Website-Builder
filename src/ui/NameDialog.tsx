import { useState } from 'react';
import { useDialogFocus } from './useDialogFocus';

interface NameDialogProps {
  title: string;
  label: string;
  initialValue?: string;
  submitLabel?: string;
  /**
   * Attempt the action; return an error message to keep the dialog open with
   * that message, or null when it succeeded (the dialog then closes).
   */
  onSubmit: (name: string) => string | null;
  onClose: () => void;
}

/** Small modal for naming something (page, component) without window.prompt. */
export function NameDialog({
  title,
  label,
  initialValue = '',
  submitLabel = 'Create',
  onSubmit,
  onClose,
}: NameDialogProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(onClose);

  const submit = () => {
    const name = value.trim();
    if (name === '') {
      setError('Enter a name.');
      return;
    }
    const problem = onSubmit(name);
    if (problem) {
      setError(problem);
      return;
    }
    onClose();
  };

  return (
    <div className="dialog-backdrop" onPointerDown={onClose}>
      <div
        ref={dialogRef}
        className="settings-dialog name-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="settings-dialog-header">
          <h2>{title}</h2>
          <button type="button" className="button ghost" aria-label={`Close ${title}`} onClick={onClose}>
            ×
          </button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="token-field">
            <label htmlFor="name-dialog-input">{label}</label>
            <input
              id="name-dialog-input"
              data-autofocus
              value={value}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'name-dialog-error' : undefined}
              onChange={(event) => {
                setValue(event.target.value);
                setError(null);
              }}
            />
          </div>
          {error && (
            <p className="field-error" id="name-dialog-error" role="alert">
              {error}
            </p>
          )}
          <div className="token-inspector-actions">
            <button type="submit" className="button primary">
              {submitLabel}
            </button>
            <button type="button" className="button ghost" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
