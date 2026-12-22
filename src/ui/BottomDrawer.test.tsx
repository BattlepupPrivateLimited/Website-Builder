// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BottomDrawer } from './BottomDrawer';

function setup() {
  return render(
    <BottomDrawer
      tokenCount={3}
      assetCount={2}
      tokensAction={<button type="button">+ New token</button>}
      assetsAction={<span>Import action</span>}
      tokens={<div>tokens-body</div>}
      assets={<div>assets-body</div>}
    />,
  );
}

function pane(id: string) {
  return document.getElementById(id);
}

describe('bottom drawer (SPEC-0007 S1)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('starts folded with count badges on the tabs', () => {
    setup();
    expect(screen.getByRole('tab', { name: /Tokens/ }).textContent).toContain('· 3');
    expect(screen.getByRole('tab', { name: /Assets/ }).textContent).toContain('· 2');
    expect(pane('bottom-panel-tokens')?.hidden).toBe(true);
    expect(pane('bottom-panel-assets')?.hidden).toBe(true);
    expect(screen.queryByRole('button', { name: /New token/ })).toBeNull();
  });

  it('opens on tab click, switches tabs, and closes on active-tab click', () => {
    setup();
    const tokensTab = screen.getByRole('tab', { name: /Tokens/ });
    fireEvent.click(tokensTab);
    expect(pane('bottom-panel-tokens')?.hidden).toBe(false);
    expect(pane('bottom-panel-assets')?.hidden).toBe(true);
    expect(screen.getByRole('button', { name: /New token/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /Assets/ }));
    expect(pane('bottom-panel-assets')?.hidden).toBe(false);
    expect(pane('bottom-panel-tokens')?.hidden).toBe(true);
    expect(screen.getByText('Import action')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /Assets/ }));
    expect(pane('bottom-panel-assets')?.hidden).toBe(true);
  });

  it('moves between tabs with arrow keys and keeps one tab in the tab order', () => {
    setup();
    const tokensTab = screen.getByRole('tab', { name: /Tokens/ });
    const assetsTab = screen.getByRole('tab', { name: /Assets/ });
    expect(tokensTab.tabIndex).toBe(0);
    expect(assetsTab.tabIndex).toBe(-1);

    tokensTab.focus();
    fireEvent.keyDown(tokensTab, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(assetsTab);
    expect(pane('bottom-panel-assets')?.hidden).toBe(false);

    fireEvent.keyDown(assetsTab, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tokensTab);
    expect(pane('bottom-panel-tokens')?.hidden).toBe(false);
  });

  it('resizes via the sash keyboard and persists open state + height', () => {
    const { container } = setup();
    fireEvent.click(screen.getByRole('tab', { name: /Tokens/ }));
    const body = container.querySelector('.bottom-drawer-body') as HTMLElement;
    const sash = screen.getByRole('separator', { name: 'Resize bottom panel' });
    expect(body.style.height).toBe('240px');
    fireEvent.keyDown(sash, { key: 'ArrowUp' });
    expect(body.style.height).toBe('256px');
    fireEvent.keyDown(sash, { key: 'ArrowUp', shiftKey: true });
    expect(body.style.height).toBe('304px');
    fireEvent.keyDown(sash, { key: 'ArrowDown' });
    expect(body.style.height).toBe('288px');

    cleanup();
    setup();
    expect(pane('bottom-panel-tokens')?.hidden).toBe(false);
    const reopenedBody = document.querySelector('.bottom-drawer-body') as HTMLElement;
    expect(reopenedBody.style.height).toBe('288px');
  });

  it('maximizes over the workspace and Esc closes back to the tab', () => {
    const { container } = setup();
    fireEvent.click(screen.getByRole('tab', { name: /Tokens/ }));
    const section = container.querySelector('.bottom-drawer') as HTMLElement;
    fireEvent.click(screen.getByRole('button', { name: 'Maximize bottom panel' }));
    expect(section.className).toContain('is-maximized');
    fireEvent.click(screen.getByRole('button', { name: 'Restore bottom panel' }));
    expect(section.className).not.toContain('is-maximized');

    fireEvent.keyDown(screen.getByRole('tab', { name: /Tokens/ }), { key: 'Escape' });
    expect(pane('bottom-panel-tokens')?.hidden).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: /Tokens/ }));
  });
});
