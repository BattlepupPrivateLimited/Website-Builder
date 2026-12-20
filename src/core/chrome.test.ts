import { describe, expect, it } from 'vitest';
import { composeChrome } from './chrome';
import { createComponentDef } from './components';
import { createNode } from './document';
import { createPage, createProject } from './project';
import { registerBuiltinNodes } from '../elements';
import type { ProjectFile } from './types';

registerBuiltinNodes();

function fixture(): { project: ProjectFile; headerId: string; footerId: string } {
  const headerDef = createComponentDef({
    id: 'site-header',
    name: 'Site header',
    root: { ...createNode('section'), children: [{ ...createNode('heading'), props: { ...createNode('heading').props, text: 'Header' } }] },
  });
  const footerDef = createComponentDef({
    id: 'site-footer',
    name: 'Site footer',
    root: { ...createNode('section'), children: [{ ...createNode('heading'), props: { ...createNode('heading').props, text: 'Footer' } }] },
  });
  const project = createProject({ id: 'p', name: 'S', pages: [{ id: 'home', slug: '' }] });
  project.components = [headerDef, footerDef];
  project.chrome = { headerId: 'site-header', footerId: 'site-footer' };
  return { project, headerId: 'site-header', footerId: 'site-footer' };
}

describe('composeChrome (SPEC-0006 M7.6)', () => {
  it('wraps header/footer instances around the page root in order', () => {
    const { project } = fixture();
    const page = createPage({ id: 'home', name: 'Home', slug: '' });
    const body = createNode('heading');
    page.root.children = [body];
    const { root, missing } = composeChrome(project, page, page.root, () => 'inst-1');
    expect(missing).toEqual([]);
    expect(root.children.map((c) => c.type)).toEqual(['component', 'heading', 'component']);
    expect(root.children[0].component?.componentId).toBe('site-header');
    expect(root.children[2].component?.componentId).toBe('site-footer');
  });

  it('honours per-page opt-outs and reports missing defs without throwing', () => {
    const { project } = fixture();
    project.chrome = { headerId: 'missing-h', footerId: 'site-footer' };
    const page = createPage({ id: 'home', name: 'Home', slug: '' });
    page.chrome = { footer: false };
    const { root, missing } = composeChrome(project, page, page.root, () => 'inst-1');
    expect(root).toBe(page.root);
    expect(missing).toEqual(['missing-h']);
  });

  it('never composes chrome onto print designs', () => {
    const { project } = fixture();
    const flyer = createPage({
      id: 'flyer',
      name: 'Flyer',
      slug: 'flyer',
      kind: 'print',
      printFormat: { widthMm: 210, heightMm: 297, orientation: 'portrait', marginMm: 10 },
    });
    const { root, missing } = composeChrome(project, flyer, flyer.root, () => 'inst-1');
    expect(root).toBe(flyer.root);
    expect(missing).toEqual([]);
  });
});
