// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPage, createProject } from '../core/project';
import { registerBuiltinNodes } from '../elements';
import { Viewport } from './Viewport';

registerBuiltinNodes();

function setup(previewMode = false) {
  const page = createPage();
  const project = createProject({ pages: [{ id: page.id, slug: '' }] });
  const result = render(
    <Viewport
      project={project}
      page={page}
      selectedIds={[]}
      activeBreakpointId={project.breakpoints[0].id}
      onSelect={vi.fn()}
      onActivateBreakpoint={vi.fn()}
      previewMode={previewMode}
    />,
  );
  return { ...result, page, project };
}

describe('Viewport overflow modes', () => {
  afterEach(() => cleanup());

  it('keeps the viewport outline and open canvas while editing', () => {
    const { container } = setup();
    expect(container.querySelector('.viewport-canvas.is-edit')).toBeTruthy();
    expect(container.querySelector('.viewport-outline')).toBeTruthy();
  });

  it('clips and scrolls in preview without the edit outline', () => {
    const { container } = setup(true);
    expect(container.querySelector('.viewport-canvas.is-preview')).toBeTruthy();
    expect(container.querySelector('.viewport-outline')).toBeNull();
  });

  it('renders one clipped true-size sheet for print pages (SPEC-0007 S5)', () => {
    const page = createPage({
      name: 'Gig flyer',
      slug: 'gig-flyer',
      kind: 'print',
      printFormat: { widthMm: 210, heightMm: 297, orientation: 'portrait', marginMm: 10 },
    });
    const project = createProject({ pages: [{ id: page.id, slug: 'gig-flyer' }] });
    const { container } = render(
      <Viewport
        project={project}
        page={page}
        selectedIds={[]}
        activeBreakpointId={project.breakpoints[0].id}
        onSelect={vi.fn()}
        onActivateBreakpoint={vi.fn()}
      />,
    );
    // One sheet, clipped in edit mode too, no dashed edit outline, no aspect picker.
    expect(container.querySelectorAll('.breakpoint-frame')).toHaveLength(1);
    expect(container.querySelector('.viewport-canvas.is-print.is-edit')).toBeTruthy();
    expect(container.querySelector('.viewport-outline')).toBeNull();
    expect(container.querySelector('.print-safe-area')).toBeTruthy();
    expect(container.querySelector('select[aria-label="Frame aspect ratio"]')).toBeNull();
    expect(container.textContent).toContain('A4 portrait · 210×297mm · margin 10mm');
    expect(container.textContent).toContain('Print · 1 sheet');
  });

  it('composes shared chrome onto web canvases but never onto print sheets (M7.6)', async () => {
    const { createComponentDef } = await import('../core/components');
    const { createNode } = await import('../core/document');
    const headerDef = createComponentDef({
      id: 'site-header',
      name: 'Site header',
      root: {
        ...createNode('section'),
        children: [{ ...createNode('heading'), props: { ...createNode('heading').props, text: 'Site header' } }],
      },
    });
    const web = createPage({ name: 'Home', slug: '' });
    web.root.children = [{ ...createNode('heading'), props: { ...createNode('heading').props, text: 'Body content' } }];
    const project = createProject({ pages: [{ id: web.id, slug: '' }] });
    project.components = [headerDef];
    project.chrome = { headerId: 'site-header' };
    const { container, rerender } = render(
      <Viewport
        project={project}
        page={web}
        selectedIds={[]}
        activeBreakpointId={project.breakpoints[0].id}
        onSelect={vi.fn()}
        onActivateBreakpoint={vi.fn()}
      />,
    );
    expect(container.textContent).toContain('Site header');
    expect(container.textContent).toContain('Body content');

    const print = createPage({
      name: 'Flyer',
      slug: 'flyer',
      kind: 'print',
      printFormat: { widthMm: 210, heightMm: 297, orientation: 'portrait', marginMm: 10 },
    });
    print.root.children = web.root.children;
    rerender(
      <Viewport
        project={project}
        page={print}
        selectedIds={[]}
        activeBreakpointId={project.breakpoints[0].id}
        onSelect={vi.fn()}
        onActivateBreakpoint={vi.fn()}
      />,
    );
    expect(container.textContent).not.toContain('Site header');
  });
});
