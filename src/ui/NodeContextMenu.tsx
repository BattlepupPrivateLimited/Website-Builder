import { useEffect, useRef } from 'react';
import { ArrangeControls } from './ArrangeControls';
import type { ArrangeCommand } from './arrange';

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
      role="menu"
      aria-label={`Arrange ${nodeName}`}
      style={{ left: x, top: y }}
      onContextMenu={(event) => event.preventDefault()}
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
