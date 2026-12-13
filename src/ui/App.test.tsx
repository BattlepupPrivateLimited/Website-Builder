// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import { App } from './App';

registerBuiltinNodes();

afterEach(() => cleanup());

describe('App shell (M3 smoke)', () => {
  it('renders the editor with starter tokens and the components panel', () => {
    render(<App />);
    expect(screen.getByText('Design tokens')).toBeTruthy();
    expect(screen.getAllByText('Components').length).toBeGreaterThan(0);
    // Starter palette from SPEC-0002 Q6 is present for a fresh project.
    expect(screen.getByText('color/primary')).toBeTruthy();
    expect(screen.getByText('spacing/md')).toBeTruthy();
    // Existing editor surfaces still mount.
    expect(screen.getByText('Elements')).toBeTruthy();
    expect(screen.getByText('Hierarchy')).toBeTruthy();
  });
});
