// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import { createNode, insertNode } from './document';
import { isMaskShape, polygonPoints, shapeMaskDataUri, shapePointsAttribute, starPoints } from './shapes';
import { resolveAttributes, resolveStyle } from '../render/style';
import { resolveNodeDef } from './registry';
import { createPage, createProject } from './project';
import { exportSite } from '../render/site';

registerBuiltinNodes();

describe('SVG shape geometry', () => {
  it('computes regular polygon points in the 100x100 box', () => {
    const points = polygonPoints(4).split(' ');
    expect(points).toHaveLength(4);
    expect(points[0]).toBe('50,2');
    expect(polygonPoints(2)).toBe(polygonPoints(3));
  });

  it('computes star points alternating outer/inner radii', () => {
    expect(starPoints(5).split(' ')).toHaveLength(10);
    expect(starPoints(5, 50, 50, 48, 0.5).split(' ')[0]).toBe('50,2');
  });

  it('derives mask data URIs and recognises mask shapes', () => {
    const uri = shapeMaskDataUri('circle');
    expect(uri.startsWith('data:image/svg+xml;utf8,')).toBe(true);
    expect(decodeURIComponent(uri.split(',')[1])).toContain('<circle');
    expect(isMaskShape('star')).toBe(true);
    expect(isMaskShape('blob')).toBe(false);
    expect(isMaskShape(undefined)).toBe(false);
  });

  it('shapePointsAttribute reads polygon/star props, null otherwise', () => {
    const poly = { ...createNode('svg-polygon'), props: { ...createNode('svg-polygon').props, 'polygon-sides': 6 } };
    expect(shapePointsAttribute(poly)?.split(' ')).toHaveLength(6);
    expect(shapePointsAttribute(createNode('svg-circle'))).toBeNull();
  });
});

describe('shape masks and computed points in resolution', () => {
  it('resolveStyle turns mask-shape into mask-image declarations', () => {
    const stack = {
      ...createNode('stack'),
      props: { ...createNode('stack').props, 'mask-shape': 'star', 'mask-points': 6 },
    };
    const style = resolveStyle(resolveNodeDef('stack'), stack);
    expect(style['mask-image']).toContain('data:image/svg+xml;utf8,');
    expect(style['-webkit-mask-image']).toBe(style['mask-image']);
    expect(style['mask-size']).toBe('100% 100%');
    const plain = resolveStyle(resolveNodeDef('stack'), createNode('stack'));
    expect(plain['mask-image']).toBeUndefined();
  });

  it('resolveAttributes injects computed points for polygon/star elements', () => {
    const star = createNode('star');
    const attrs = resolveAttributes(resolveNodeDef('star'), star);
    expect(attrs.points?.split(' ')).toHaveLength(10);
    expect(attrs.fill).toBe('#7b6cf6');
    const rect = resolveAttributes(resolveNodeDef('svg-rect'), createNode('svg-rect'));
    expect(rect.width).toBe('80');
    expect(rect.points).toBeUndefined();
  });

  it('shapes nest inside an SVG canvas but not directly under a stack', () => {
    const svg = createNode('svg');
    const page = { ...createNode('page'), children: [svg] };
    expect(() => insertNode(page, svg.id, createNode('svg-circle'))).not.toThrow();
    const stack = createNode('stack');
    const root = { ...createNode('page'), children: [stack] };
    expect(() => insertNode(root, stack.id, createNode('svg-circle'))).toThrow(/SVG Canvas/);
  });

  it('exports SVG shapes and mask CSS in a site export', () => {
    const page = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home' });
    const svg = { ...createNode('svg'), children: [createNode('star'), createNode('svg-circle')] };
    const masked = {
      ...createNode('stack'),
      props: { ...createNode('stack').props, 'mask-shape': 'circle' },
      children: [svg],
    };
    page.root.children = [masked];
    const project = createProject({ name: 'S', pages: [{ id: 'home', slug: '' }] });
    const { files, warnings } = exportSite(project, { home: page }, {});
    expect(warnings).toEqual([]);
    const html = files['index.html'] as string;
    expect(html).toContain('<svg');
    expect(html).toContain('<polygon');
    expect(html).toContain('points="50,2');
    expect(html).toContain('<circle');
    const css = files['styles.css'] as string;
    expect(css).toContain('mask-image: url("data:image/svg+xml;utf8,');
    expect(css).toContain('-webkit-mask-image');
  });
});
