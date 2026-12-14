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
});
