// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewPrintDialog } from './NewPrintDialog';

afterEach(() => cleanup());

describe('NewPrintDialog (SPEC-0007 R6)', () => {
  it('creates from a preset with a live trim summary', () => {
    const onSubmit = vi.fn();
    render(<NewPrintDialog open onSubmit={onSubmit} onClose={vi.fn()} />);
    expect(screen.getByText(/A4 portrait · trim 210×297mm · safe 190×277mm/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Letter landscape/ }));
    expect(screen.getByText(/Letter landscape · trim 279.4×215.9mm/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Gig flyer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create design' }));
    expect(onSubmit).toHaveBeenCalledWith('Gig flyer', {
      widthMm: 279.4,
      heightMm: 215.9,
      orientation: 'landscape',
      marginMm: 10,
    });
  });

  it('validates custom sizes inline and disables create', () => {
    render(<NewPrintDialog open onSubmit={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Custom/ }));
    fireEvent.change(screen.getByLabelText('Width'), { target: { value: '5' } });
    expect(screen.getByRole('alert').textContent).toContain('widthMm');
    expect((screen.getByRole('button', { name: 'Create design' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('prefills in edit mode and submits Save format', () => {
    const onSubmit = vi.fn();
    render(
      <NewPrintDialog
        open
        initial={{
          name: 'Gig flyer',
          format: { widthMm: 210, heightMm: 297, orientation: 'portrait', marginMm: 15 },
        }}
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Edit print format' })).toBeTruthy();
    expect(screen.getByText(/safe 180×267mm/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save format' }));
    expect(onSubmit).toHaveBeenCalledWith('Gig flyer', {
      widthMm: 210,
      heightMm: 297,
      orientation: 'portrait',
      marginMm: 15,
    });
  });
});
