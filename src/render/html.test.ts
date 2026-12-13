import { describe, expect, it } from 'vitest';
import { createNode } from '../core/document';
import type { SceneNode } from '../core/types';
import { registerBuiltinNodes } from '../elements';
import { exportDocumentToHtml, renderNodeToHtml } from './html';

registerBuiltinNodes();

describe('static HTML export of library elements', () => {
  it('emits boolean attributes bare only when true, and maps label for', () => {
    const input: SceneNode = {
      ...createNode('input'),
      props: { ...createNode('input').props, type: 'email', id: 'email', name: 'email', required: true, disabled: false },
    };
    const html = renderNodeToHtml(input);
    expect(html).toContain('required=""');
    expect(html).not.toContain('disabled');
    expect(html).toContain('id="email"');

    const label: SceneNode = { ...createNode('label'), props: { text: 'Email', for: 'email' } };
    expect(renderNodeToHtml(label)).toContain('<label');
    expect(renderNodeToHtml(label)).toContain('for="email"');
    expect(renderNodeToHtml(label)).toContain('Email');
  });

  it('emits form, media, list and table structure with void elements unclosed', () => {
    const option = (value: string, text: string, selected = false): SceneNode => ({
      ...createNode('option'),
      props: { ...createNode('option').props, value, text, selected },
    });
    const select: SceneNode = {
      ...createNode('select'),
      props: { ...createNode('select').props, name: 'choice' },
      children: [option('one', 'One'), option('two', 'Two', true)],
    };
    const videoHtml = renderNodeToHtml({
      ...createNode('video'),
      props: { ...createNode('video').props, src: 'clip.mp4', controls: true, autoplay: false },
    });
    expect(videoHtml).toContain('controls=""');
    expect(videoHtml).not.toContain('autoplay');
    expect(videoHtml).toContain('</video>');

    const selectHtml = renderNodeToHtml(select);
    expect(selectHtml).toContain('selected=""');
    expect(selectHtml).toContain('<option');

    const dividerHtml = renderNodeToHtml(createNode('divider'));
    expect(dividerHtml).toContain('<hr');
    expect(dividerHtml).not.toContain('</hr>');

    const cell: SceneNode = { ...createNode('table-cell'), props: { ...createNode('table-cell').props, text: 'A1' } };
    const row: SceneNode = { ...createNode('table-row'), children: [cell] };
    const table: SceneNode = { ...createNode('table'), children: [row] };
    const tableHtml = renderNodeToHtml(table);
    expect(tableHtml).toContain('<table');
    expect(tableHtml).toContain('<tr');
    expect(tableHtml).toContain('<td');
    expect(tableHtml).toContain('A1');
  });

  it('kebab-cases camelCase baseStyle keys in exported CSS', () => {
    const html = renderNodeToHtml(createNode('stack'));
    expect(html).toContain('flex-direction: column');
    expect(html).not.toContain('flexDirection');
  });

  it('exports custom-css declarations in the style attribute', () => {
    const box: SceneNode = {
      ...createNode('section'),
      props: { ...createNode('section').props, 'custom-css': 'letter-spacing: 2px; color: red' },
    };
    const html = renderNodeToHtml(box);
    expect(html).toContain('letter-spacing: 2px');
    expect(html).toContain('color: red');
  });

  it('canonicalises custom-css names and lets them override property declarations', () => {
    const box: SceneNode = {
      ...createNode('section'),
      // Section default padding is 32px; raw PADDING must replace it exactly once.
      props: {
        ...createNode('section').props,
        'custom-css': 'PADDING: 4px; marginTop: 9px; --brandColor: pink; -ms-transform: none',
      },
    };
    const html = renderNodeToHtml(box);
    expect(html).toContain('padding: 4px;');
    expect(html).not.toContain('padding: 32px');
    expect(html).toContain('margin-top: 9px;');
    expect(html).toContain('--brandColor: pink;');
    expect(html).toContain('-ms-transform: none;');
  });

  it('exports a full document containing the new landmarks', () => {
    const header: SceneNode = { ...createNode('header'), children: [] };
    const document = {
      version: 1 as const,
      name: 'Site',
      updatedAt: new Date().toISOString(),
      root: { ...createNode('page'), children: [header] },
    };
    const html = exportDocumentToHtml(document);
    expect(html).toContain('<header');
    expect(html).toContain('</header>');
  });
});
