// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPage, createProject } from '../core/project';
import { registerBuiltinNodes } from '../elements';
import { PageList } from './PageList';

registerBuiltinNodes();

afterEach(() => cleanup());

describe('PageList delete', () => {
  it('deletes a page and disables deletion when only one is left', () => {
    const home = createPage({ id: 'home', name: 'Home', slug: '' });
    const about = createPage({ id: 'about', name: 'About', slug: 'about' });
    const pages = { home, about };
    const project = createProject({
      pages: [
        { id: 'home', slug: '' },
        { id: 'about', slug: 'about' },
      ],
    });
    const onDelete = vi.fn();
    const { rerender } = render(
      <PageList
        project={project}
        pages={pages}
        activePageId="home"
        onSwitch={vi.fn()}
        onAdd={vi.fn()}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete page About' }));
    // First click only arms the in-place confirmation.
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Delete page “About”');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Delete page About' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete page' }));
    expect(onDelete).toHaveBeenCalledWith('about');

    rerender(
      <PageList
        project={{ ...project, pages: [{ id: 'home', slug: '' }] }}
        pages={{ home }}
        activePageId="home"
        onSwitch={vi.fn()}
        onAdd={vi.fn()}
        onDelete={onDelete}
      />,
    );
    expect(
      (screen.getByRole('button', { name: 'Delete page Home' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('groups print designs separately with format badges and web-only delete guard', () => {
    const home = createPage({ id: 'home', name: 'Home', slug: '' });
    const flyer = createPage({
      id: 'flyer',
      name: 'Gig flyer',
      slug: 'gig-flyer',
      kind: 'print',
      printFormat: { widthMm: 210, heightMm: 297, orientation: 'portrait', marginMm: 10 },
    });
    const project = createProject({
      pages: [
        { id: 'home', slug: '' },
        { id: 'flyer', slug: 'gig-flyer' },
      ],
    });
    const onAddPrint = vi.fn();
    render(
      <PageList
        project={project}
        pages={{ home, flyer }}
        activePageId="home"
        onSwitch={vi.fn()}
        onAdd={vi.fn()}
        onAddPrint={onAddPrint}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText('Web pages')).toBeTruthy();
    expect(screen.getByText('Print designs')).toBeTruthy();
    expect(screen.getByText(/PRINT · A4 portrait/)).toBeTruthy();
    expect(screen.getByText(/trim 210×297mm · safe 10mm/)).toBeTruthy();
    // The only web page cannot be deleted; the print design can.
    expect((screen.getByRole('button', { name: 'Delete page Home' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Delete page Gig flyer' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Print/ }));
    expect(onAddPrint).toHaveBeenCalled();
  });
});
