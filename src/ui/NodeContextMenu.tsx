import { useEffect, useRef } from 'react';
import { ArrangeControls } from './ArrangeControls';
import type { ArrangeCommand } from './arrange-catalog';

interface NodeContextMenuProps {
  x: number;
  y: number;
  nodeName: string;
  onCommand: (command: ArrangeCommand) => void;
  onClose: () => void;
}

/**
 * Right-click quick actions on a canvas element. Closes on Escape, outside
 * pointer-down or after running a command; the command list is shared with
 * the inspector Arrange section so both stay in sync.
 */
export function NodeContextMenu({ x, y, nodeName, onCommand, onClose }: NodeContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  // Focus moves into the popover so it is operable from the keyboard, and
  // returns to whatever had focus before it closes.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="node-context-menu"
      role="dialog"
      aria-label={`Arrange ${nodeName}`}
      style={{ left: x, top: y }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        const buttons = [
          ...(ref.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? []),
        ];
        const index = buttons.indexOf(document.activeElement as HTMLElement);
        if (index < 0) return;
        event.preventDefault();
        const delta = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
        buttons[(index + delta + buttons.length) % buttons.length].focus();
      }}
    >
      <p className="node-context-title">{nodeName}</p>
      <ArrangeControls
        compact
        onCommand={(command) => {
          onCommand(command);
          onClose();
        }}
      />
    </div>
  );
}
