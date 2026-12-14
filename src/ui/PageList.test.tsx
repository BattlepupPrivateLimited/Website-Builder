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
});
