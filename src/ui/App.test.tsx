// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import { App } from './App';

registerBuiltinNodes();

afterEach(() => cleanup());
beforeEach(() => localStorage.clear());

describe('App shell (M3 smoke)', () => {
  it('renders the editor with starter tokens and hierarchy menus', async () => {
    render(<App />);
    // Tokens live in the bottom drawer now (SPEC-0007 S1): folded behind its tab.
    fireEvent.click(await screen.findByRole('tab', { name: /Tokens/ }));
    // Starter palette from SPEC-0002 Q6 is present for a fresh project.
    expect(await screen.findByText('color/primary')).toBeTruthy();
    // Elements/Components drawers are gone; the hierarchy header owns them.
    expect(screen.queryByText('Elements')).toBeNull();
    expect(screen.queryByText('Components')).toBeNull();
    expect(screen.getByText('Hierarchy')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add element or component' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hierarchy options' })).toBeTruthy();
  });

  it('opens the add-element popover on + with the search focused', async () => {
    render(<App />);
    await screen.findByRole('tab', { name: /Tokens/ });
    fireEvent.keyDown(document.body, { key: '+' });
    const search = await screen.findByLabelText('Search elements');
    expect(document.activeElement).toBe(search);
  });
});

describe('App shell (naming dialog)', () => {
  it('creates a page from the dialog and keeps duplicate slugs inline', async () => {
    render(<App />);
    await screen.findByRole('tab', { name: /Tokens/ });
    fireEvent.click(screen.getByRole('button', { name: '+ Page' }));
    fireEvent.change(await screen.findByLabelText('Page name'), { target: { value: 'About' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create page' }));
    expect(await screen.findByRole('button', { name: /^About/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '+ Page' }));
    fireEvent.change(await screen.findByLabelText('Page name'), { target: { value: 'About' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create page' }));
    expect((await screen.findByRole('alert')).textContent).toContain('already exists');
    expect(screen.getByLabelText('Page name')).toBeTruthy();
  });
});

describe('App shell (M4 project IO)', () => {
  it('shows the assets panel, page metadata, and the dirty indicator after boot', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('tab', { name: /Assets/ }));
    expect(
      await screen.findByText('No assets yet. Import images or media to use them from the inspector.'),
    ).toBeTruthy();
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

describe('App shell (arrange)', () => {
  it('makes arrange commands undoable history entries', async () => {
    render(<App />);
    await screen.findByRole('tab', { name: /Tokens/ });
    // Select the Body root row in the hierarchy.
    const row = document.querySelector('[data-tree-id]');
    if (!row) throw new Error('hierarchy row not found');
    fireEvent.click(row.querySelector('.tree-row') ?? row);

    // Body defaults to flex column, so arranging as grid is a visible change.
    // Default scope is the mobile breakpoint, so the patch is an override.
    fireEvent.click(await screen.findByRole('button', { name: 'Arrange as grid' }));
    expect((screen.getByLabelText(/^Display/) as HTMLSelectElement).value).toBe('grid');

    const undo = screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    fireEvent.click(undo);
    expect((screen.getByLabelText(/^Display/) as HTMLSelectElement).value).toBe('flex');
  });

  it('keeps document shortcuts from firing behind a modal dialog', async () => {
    render(<App />);
    await screen.findByRole('tab', { name: /Tokens/ });
    const row = document.querySelector('[data-tree-id]');
    if (!row) throw new Error('hierarchy row not found');
    fireEvent.click(row.querySelector('.tree-row') ?? row);
    fireEvent.click(await screen.findByRole('button', { name: 'Arrange as grid' }));
    expect((screen.getByLabelText(/^Display/) as HTMLSelectElement).value).toBe('grid');

    fireEvent.click(screen.getByRole('button', { name: 'Page and project settings' }));
    await screen.findByRole('dialog', { name: 'Page and project settings' });
    const focused = document.activeElement ?? document.body;
    fireEvent.keyDown(focused, { key: 'z', ctrlKey: true });

    expect((screen.getByLabelText(/^Display/) as HTMLSelectElement).value).toBe('grid');
  });
});
