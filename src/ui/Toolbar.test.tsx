// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Toolbar } from './Toolbar';

afterEach(() => cleanup());

function setup(overrides: Partial<Parameters<typeof Toolbar>[0]> = {}) {
  const onExportFolder = vi.fn();
  render(
    <Toolbar
      canUndo={false}
      canRedo={false}
      onUndo={vi.fn()}
      onRedo={vi.fn()}
      onNew={vi.fn()}
      onSave={vi.fn()}
      onLoad={vi.fn()}
      onOpenFolder={vi.fn()}
      onExport={vi.fn()}
      onExportFolder={onExportFolder}
      folderName={null}
      fsaSupported={true}
      dirty={false}
      onSettings={vi.fn()}
      {...overrides}
    />,
  );
  return { onExportFolder };
}

describe('Toolbar export menu (SPEC-0006 R7)', () => {
  it('opens the folder-export item from the caret and fires the handler', () => {
    const { onExportFolder } = setup();
    expect(screen.queryByRole('menuitem', { name: /Export site to folder/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More export options' }));
    const item = screen.getByRole('menuitem', { name: /Export site to folder/ });
    expect(item).toBeTruthy();
    fireEvent.click(item);
    expect(onExportFolder).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menuitem', { name: /Export site to folder/ })).toBeNull();
  });

  it('disables the folder item without File System Access', () => {
    setup({ fsaSupported: false, onExportFolder: vi.fn() });
    fireEvent.click(screen.getByRole('button', { name: 'More export options' }));
    const item = screen.getByRole('menuitem', { name: /Export site to folder/ }) as HTMLButtonElement;
    expect(item.disabled).toBe(true);
    expect(screen.getByText('Needs Chrome/Edge')).toBeTruthy();
  });
});
