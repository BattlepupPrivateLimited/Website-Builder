// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import { ElementPalette } from './ElementPalette';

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
});
