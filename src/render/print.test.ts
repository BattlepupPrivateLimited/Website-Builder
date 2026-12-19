import { describe, expect, it } from 'vitest';
import { createNode } from '../core/document';
import { createPage, createProject } from '../core/project';
import { registerBuiltinNodes } from '../elements';
import { exportPrintPage } from './site';

registerBuiltinNodes();

function fixture() {
  const web = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home' });
  const flyer = createPage({
    id: 'flyer',
    name: 'Gig flyer',
    slug: 'gig-flyer',
    title: 'Gig flyer',
    kind: 'print',
    printFormat: { widthMm: 210, heightMm: 297, orientation: 'portrait', marginMm: 10 },
  });
  const img = {
    ...createNode('image'),
    props: { ...createNode('image').props, src: 'assets/hero.jpg', alt: 'Hero' },
  };
  const linked = {
    ...createNode('link'),
    props: { ...createNode('link').props, 'href-page-id': 'home' },
  };
  const button = {
    ...createNode('button'),
    actions: [{ id: 'a1', trigger: 'click' as const, kind: 'toggle' as const, targetId: img.id }],
  };
  flyer.root.children = [img, linked, button];
  const project = createProject({
    id: 'p',
    name: 'Site',
    pages: [
      { id: 'home', slug: '' },
      { id: 'flyer', slug: 'gig-flyer' },
    ],
  });
  project.assets = [{ path: 'assets/hero.jpg', name: 'hero.jpg', size: 3, mime: 'image/jpeg' }];
  return { project, flyer, web };
}

describe('standalone print export (SPEC-0007 S6)', () => {
  it('emits one self-contained HTML file at trim size with embedded assets', () => {
    const { project, flyer } = fixture();
    const { filename, html, warnings } = exportPrintPage(project, flyer, {
      'assets/hero.jpg': new Uint8Array([1, 2, 3]),
    });
    expect(filename).toBe('gig-flyer-a4-portrait.html');
    expect(html).toContain('@page { size: 210mm 297mm; margin: 10mm; }');
    expect(html).toContain('width: 190mm; height: 277mm');
    expect(html).toContain('print-color-adjust: exact');
    expect(html).toContain('data:image/jpeg;base64,AQID');
    expect(html).toContain('<body class="print-sheet ');
    expect(html).not.toContain('runtime.js');
    expect(html).not.toContain('@media (min-width');
    expect(warnings.some((w) => w.includes('Stripped 1 interaction'))).toBe(true);
    expect(warnings.some((w) => w.includes('Links are not exported'))).toBe(true);
    expect(html).toContain('href="#"');
  });

  it('warns and falls back to "#" when asset bytes are missing', () => {
    const { project, flyer } = fixture();
    const { html, warnings } = exportPrintPage(project, flyer, {});
    expect(html).not.toContain('data:image/jpeg');
    expect(warnings.some((w) => w.includes('assets/hero.jpg') && w.includes('embed'))).toBe(true);
  });

  it('rejects non-print pages', () => {
    const { project, web } = fixture();
    expect(() => exportPrintPage(project, web, {})).toThrow(/not a print design/);
  });
});
