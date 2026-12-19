import { describe, expect, it } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import { exportSite } from '../render/site';
import { createNode } from './document';
import { createPage, createProject } from './project';
import { isRadialContainer, radialAngle, radialChildDeclarations, radialInputFrom } from './radial';
import { tokenRef } from './tokens';
import type { SceneNode } from './types';

registerBuiltinNodes();

describe('radial placement (SPEC-0008 A2)', () => {
  it('deals angles: full ring wraps, partial sweep is endpoints-inclusive', () => {
    expect(radialAngle(0, 1, -90, 360)).toBe(-90);
    expect([0, 1, 2, 3].map((i) => radialAngle(i, 4, -90, 360))).toEqual([-90, 0, 90, 180]);
    expect([0, 1, 2].map((i) => radialAngle(i, 3, -90, 180))).toEqual([-90, 0, 90]);
  });

  it('builds calc() trig declarations with orientation transforms', () => {
    const upright = radialChildDeclarations(1, 4, { radius: '120px', startAngle: -90, sweep: 360, orientation: 'upright' });
    expect(upright.position).toBe('absolute');
    expect(upright.left).toBe('calc(50% + (120px * cos(0deg)))');
    expect(upright.top).toBe('calc(50% + (120px * sin(0deg)))');
    expect(upright.transform).toBe('translate(-50%, -50%)');
    const tangent = radialChildDeclarations(0, 4, { radius: '10rem', startAngle: -90, sweep: 360, orientation: 'tangent' });
    expect(tangent.transform).toBe('translate(-50%, -50%) rotate(0deg)');
  });

  it('reads inputs from effective props with defaults and token radius', () => {
    expect(radialInputFrom({})).toEqual({ radius: '120px', startAngle: -90, sweep: 360, orientation: 'upright' });
    const input = radialInputFrom({
      'radial-radius': tokenRef('spacing/md'),
      'radial-start-angle': 45,
      'radial-sweep': '180',
      'radial-orientation': 'tangent',
    });
    expect(input).toEqual({ radius: 'var(--spacing-md)', startAngle: 45, sweep: 180, orientation: 'tangent' });
  });

  it('recognizes radial containers by type or display', () => {
    const radial = createNode('radial');
    const stack = createNode('stack');
    expect(isRadialContainer(radial, {})).toBe(true);
    expect(isRadialContainer(stack, { display: 'radial' })).toBe(true);
    expect(isRadialContainer(stack, { display: 'flex' })).toBe(false);
  });

  it('exports ring placement in shared CSS and composes child transforms', () => {
    const child = (id: string, extra: Record<string, string> = {}): SceneNode => ({
      ...createNode('heading'),
      id,
      props: { ...createNode('heading').props, ...extra },
    });
    const home = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home' });
    const ring = {
      ...createNode('radial'),
      id: 'ring',
      children: [child('c1'), child('c2', { rotate: '10deg' }), child('c3')],
    };
    home.root.children = [ring];
    const project = createProject({ id: 'p', name: 'S', pages: [{ id: 'home', slug: '' }] });
    const { files, warnings } = exportSite(project, { home }, {});
    const css = files['styles.css'] as string;
    expect(warnings).toEqual([]);
    expect(css).toContain('calc(50% + (120px * cos(-90deg)))');
    expect(css).toContain('calc(50% + (120px * cos(30deg)))');
    // Child's own rotate composes after the ring centering translate.
    expect(css).toContain('translate(-50%, -50%) rotate(10deg)');
    expect(css).not.toContain('display: radial');
  });
});
