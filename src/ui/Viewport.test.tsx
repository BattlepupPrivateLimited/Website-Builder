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
});
