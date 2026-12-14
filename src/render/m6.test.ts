// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createNode } from '../core/document';
import { createPage, createProject } from '../core/project';
import { serializePage, parsePage } from '../core/serialize';
import type { SceneNode } from '../core/types';
import { registerBuiltinNodes } from '../elements';
import { createPreset } from '../elements/presets';
import { exportSite } from './site';
import {
  pseudoStyleDeclarations,
  resolveAnchorStyle,
  resolveStyle,
  resolveTransform,
  stateStyleDeclarations,
} from './style';
import { resolveNodeDef } from '../core/registry';

registerBuiltinNodes();

function siteWith(root: SceneNode) {
  const page = createPage({ name: 'Home', slug: '', title: 'Home' });
  const pageFile = { ...page, root };
  const project = createProject({ name: 'Site', pages: [{ id: page.id, slug: '' }] });
  return exportSite(project, { [page.id]: pageFile }, {});
}

describe('anchors + transforms (Req 23/28)', () => {
  it('maps corner anchors to insets and implies absolute positioning', () => {
    const { declarations } = resolveAnchorStyle({ anchor: 'top-left', 'offset-x': '10px', 'offset-y': '20px' });
    expect(declarations).toMatchObject({ top: '20px', left: '10px', position: 'absolute' });
  });

  it('centers edge anchors with calc translations', () => {
    const center = resolveAnchorStyle({ anchor: 'center', 'offset-x': '0px', 'offset-y': '0px' });
    expect(center.declarations.left).toBe('50%');
    expect(center.translate).toContain('translate(calc(-50% + 0px)');
    const top = resolveAnchorStyle({ anchor: 'top-center', 'offset-x': '4px', 'offset-y': '8px' });
    expect(top.declarations.top).toBe('8px');
    expect(top.translate).toContain('translateX(calc(-50% + 4px))');
  });

  it('stretches with all four insets', () => {
    const { declarations } = resolveAnchorStyle({ anchor: 'stretch', 'offset-x': '6px', 'offset-y': '2px' });
    expect(declarations).toMatchObject({ top: '2px', right: '6px', bottom: '2px', left: '6px' });
  });

  it('composes transform components, skipping identity scale', () => {
    expect(resolveTransform({ 'translate-x': '10px', rotate: '45deg', scale: 2, 'skew-x': '5deg' })).toBe(
      'translate(10px, 0px) rotate(45deg) scale(2) skew(5deg, 0deg)',
    );
    expect(resolveTransform({ scale: 1 })).toBe('');
  });

  it('resolveStyle merges anchor translate with user transform', () => {
    const node = createNode('stack');
    const style = resolveStyle(resolveNodeDef('stack'), node, {
      ...node.props,
      anchor: 'center',
      'offset-x': '0px',
      'offset-y': '0px',
      'translate-x': '12px',
    });
    expect(style.transform).toContain('translate(calc(-50% + 0px)');
    expect(style.transform).toContain('translate(12px, 0px)');
    expect(style.position).toBe('absolute');
  });
});

describe('states + pseudos (Req 29/30)', () => {
  it('resolves state declarations through the PropertyDef contract', () => {
    const node = {
      ...createNode('button'),
      stateProps: { hover: { 'background-color': '#ff0000' }, focus: { 'border-radius': '4px' } },
    };
    expect(stateStyleDeclarations(resolveNodeDef('button'), node, 'hover')).toEqual({
      'background-color': '#ff0000',
    });
    expect(stateStyleDeclarations(resolveNodeDef('button'), node, 'active')).toEqual({});
  });

  it('resolves pseudo declarations with quoted content', () => {
    const pseudo = {
      ...createNode('pseudo-before'),
      props: { ...createNode('pseudo-before').props, content: '★', width: '8px' },
    };
    const decls = pseudoStyleDeclarations(pseudo);
    expect(decls.content).toBe('"★"');
    expect(decls.width).toBe('8px');
  });

  it('exports pseudo/state rules into styles.css and no pseudo elements in HTML', () => {
    const pseudo = {
      ...createNode('pseudo-before'),
      props: { ...createNode('pseudo-before').props, content: '★' },
    };
    const heading = {
      ...createNode('heading'),
      stateProps: { hover: { color: '#ff0000' } },
      children: [pseudo],
    };
    const root = { ...createNode('page'), children: [heading] };
    const { files } = siteWith(root);
    const css = files['styles.css'] as string;
    expect(css).toContain('::before');
    expect(css).toContain('content: "★"');
    expect(css).toContain(':hover');
    const html = files['index.html'] as string;
    expect(html).not.toContain('★');
  });
});

describe('actions + export runtime (Req 15-18)', () => {
  it('ships zero JS when no actions exist', () => {
    const root = { ...createNode('page'), children: [createNode('heading')] };
    const { files } = siteWith(root);
    expect(files['runtime.js']).toBeUndefined();
    expect(files['index.html'] as string).not.toContain('<script');
  });

  it('emits runtime.js + script tag when actions exist', () => {
    const target = createNode('paragraph');
    const button = {
      ...createNode('button'),
      actions: [{ id: 'a1', trigger: 'click' as const, kind: 'toggle' as const, targetId: target.id }],
    };
    const root = { ...createNode('page'), children: [button, target] };
    const { files } = siteWith(root);
    const runtime = files['runtime.js'] as string;
    expect(runtime).toContain('scrollIntoView');
    expect(runtime).toContain('"trigger":"click"');
    expect(runtime).toContain('"kind":"toggle"');
    expect(files['index.html'] as string).toContain('data-page=""');
    expect(files['index.html'] as string).toContain('runtime.js');
  });
});

describe('presets (Req 14)', () => {
  it('builds Card/Hero/Modal/Carousel as editable groups', () => {
    for (const kind of ['card', 'hero', 'modal', 'carousel'] as const) {
      const preset = createPreset(kind);
      expect(preset.children.length).toBeGreaterThan(0);
      expect(findAllTypes(preset).length).toBeGreaterThan(2);
    }
  });

  it('Modal opens/closes via toggle-target actions on its buttons', () => {
    const modal = createPreset('modal');
    const panel = modal.children.find((child) => child.name === 'Modal');
    expect(panel).toBeTruthy();
    const actionOwners = findAll(modal).filter((n) => n.actions?.length);
    expect(actionOwners.length).toBe(2);
    for (const owner of actionOwners) {
      expect(owner.actions?.[0]).toMatchObject({ trigger: 'click', kind: 'toggle', targetId: panel?.id });
    }
    expect(panel?.props.display).toBe('none');
  });

  it('serializes actions and stateProps round-trip', () => {
    const node = {
      ...createNode('button'),
      actions: [{ id: 'a1', trigger: 'submit' as const, kind: 'navigate' as const, url: 'https://example.com' }],
      stateProps: { hover: { 'background-color': '#00ff00' } },
    };
    const page = { ...createPage({ name: 'P', slug: '', title: 'P' }), root: { ...createNode('page'), children: [node] } };
    const parsed = parsePage(serializePage(page));
    const restored = parsed.root.children[0];
    expect(restored.actions).toEqual(node.actions);
    expect(restored.stateProps).toEqual(node.stateProps);
  });
});

function findAll(node: SceneNode): SceneNode[] {
  return [node, ...node.children.flatMap(findAll)];
}
function findAllTypes(node: SceneNode): string[] {
  return findAll(node).map((n) => n.type);
}
