// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import { ElementPalette, elementColor, elementHue, isContextBound } from './ElementPalette';
import { resolveNodeDef } from '../core/registry';

registerBuiltinNodes();

describe('ElementPalette', () => {
  afterEach(() => cleanup());

  it('offers Structure landmarks but never the page root', () => {
    render(<ElementPalette onAdd={vi.fn()} />);
    expect(screen.getByText('Header')).toBeTruthy();
    expect(screen.getByText('Main')).toBeTruthy();
    expect(screen.getByText('Table')).toBeTruthy();
    expect(screen.queryByText('Page')).toBeNull();
  });

  it('groups context-bound elements under a warned Needs-a-parent section', () => {
    const { container } = render(<ElementPalette onAdd={vi.fn()} />);
    expect(screen.getByText(/Needs a parent/)).toBeTruthy();
    const boundSection = container.querySelector('.palette-context-bound');
    expect(boundSection).toBeTruthy();
    // List items/table cells live in the warned group, landmarks do not.
    expect(boundSection?.textContent).toContain('List Item');
    expect(boundSection?.textContent).toContain('Header Cell');
    expect(screen.getAllByText('Header')).toHaveLength(1);
    expect(isContextBound(resolveNodeDef('list-item'))).toBe(true);
    expect(isContextBound(resolveNodeDef('heading'))).toBe(false);
  });

  it('filters elements by the search field and clears it', () => {
    render(<ElementPalette onAdd={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Search elements'), { target: { value: 'heading' } });
    expect(screen.getByText('Heading')).toBeTruthy();
    expect(screen.queryByText('Header')).toBeNull();
    fireEvent.click(screen.getByLabelText('Clear element search'));
    expect(screen.getByText('Header')).toBeTruthy();
  });

  it('adds the first match on Enter and clears the filter before closing on Escape', () => {
    const onAdd = vi.fn();
    const onAddPreset = vi.fn();
    render(<ElementPalette onAdd={onAdd} onAddPreset={onAddPreset} />);
    const search = screen.getByLabelText('Search elements');
    fireEvent.change(search, { target: { value: 'hero' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(onAddPreset).toHaveBeenCalledTimes(1);
    expect(onAdd).not.toHaveBeenCalled();
    // Escape clears the query first (the popover handles the next one).
    fireEvent.change(search, { target: { value: 'heading' } });
    fireEvent.keyDown(search, { key: 'Escape' });
    expect((search as HTMLInputElement).value).toBe('');
    expect(screen.getByText('Header')).toBeTruthy();
  });

  it('focuses the search box when asked (add-element popover)', () => {
    render(<ElementPalette onAdd={vi.fn()} autoFocusSearch />);
    expect(document.activeElement).toBe(screen.getByLabelText('Search elements'));
  });

  it('gives every element a deterministic distinct colour', () => {
    expect(elementColor('heading')).toBe(elementColor('heading'));
    expect(elementHue('heading')).not.toBe(elementHue('paragraph'));
    expect(elementColor('heading')).toContain('hsl(');
  });
});
