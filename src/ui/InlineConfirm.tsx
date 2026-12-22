import { useEffect, useRef } from 'react';

interface InlineConfirmProps {
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * In-place confirmation for destructive actions, matching the token panel's
 * pattern: an alert region with explicit Delete/Cancel buttons instead of a
 * blocking window.confirm. Focus lands on Cancel so Enter cannot destroy.
 */
export function InlineConfirm({
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: InlineConfirmProps) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);
  return (
    <div className="inline-confirm" role="alert">
      <span className="inline-confirm-message">{message}</span>
      <button type="button" className="button danger" onClick={onConfirm}>
        {confirmLabel}
      </button>
      <button ref={cancelRef} type="button" className="button ghost" onClick={onCancel}>
        {cancelLabel}
      </button>
    </div>
  );
}
