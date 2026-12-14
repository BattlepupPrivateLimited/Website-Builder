// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import { App } from './App';

registerBuiltinNodes();

afterEach(() => cleanup());

describe('App shell (M3 smoke)', () => {
  it('renders the editor with starter tokens and hierarchy menus', async () => {
    render(<App />);
    expect(await screen.findByText('Design tokens')).toBeTruthy();
    // Starter palette from SPEC-0002 Q6 is present for a fresh project.
    expect(screen.getByText('color/primary')).toBeTruthy();
    // Elements/Components drawers are gone; the hierarchy header owns them.
    expect(screen.queryByText('Elements')).toBeNull();
    expect(screen.queryByText('Components')).toBeNull();
    expect(screen.getByText('Hierarchy')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add element or component' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hierarchy options' })).toBeTruthy();
  });
});

describe('App shell (M4 project IO)', () => {
  it('shows the assets panel, page metadata, and the dirty indicator after boot', async () => {
    render(<App />);
    expect(await screen.findByText('Assets')).toBeTruthy();
    // Page/project metadata lives in the settings dialog now, not the panel.
    expect(screen.queryByText('Title (browser tab)')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Page and project settings' }));
    expect(await screen.findByText('Title (browser tab)')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Page' })).toBeTruthy();
    // Fresh projects have no explicit save yet, so the toolbar reports dirty (Q6).
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    expect(screen.getByText('No folder')).toBeTruthy();
    // jsdom has no File System Access API: the folder button is disabled, ZIP paths remain.
    const openFolder = screen.getByRole('button', { name: 'Open folder' }) as HTMLButtonElement;
    expect(openFolder.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Export site' })).toBeTruthy();
  });
});
