import { describe, expect, it } from 'vitest';
import { createNode } from '../core/document';
import { CUSTOM_CSS_PROPERTY } from '../core/properties';
import { allNodeDefs, getNodeDef, resolveNodeDef } from '../core/registry';
import { PropertyUsage } from '../core/types';
import { resolveStyle } from '../render/style';
import { registerBuiltinNodes } from './index';

registerBuiltinNodes();

describe('built-in element library', () => {
  it('registers unique types with labels, categories and tags', () => {
    const defs = allNodeDefs();
    expect(defs.length).toBe(120); // 110 + SVG canvas + 8 shapes (svg-rect/circle/ellipse/line/polyline/polygon/path + star) + html-snippet
    expect(new Set(defs.map((def) => def.type)).size).toBe(defs.length);
    for (const def of defs) {
      expect(def.label, def.type).not.toBe('');
      expect(def.category, def.type).not.toBe('');
      expect(def.tag, def.type).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });

  it('gives every property a unique name that maps to CSS, an attribute or content', () => {
    for (const def of allNodeDefs()) {
      const names = def.properties.map((property) => property.name);
      expect(new Set(names).size, `${def.type} has duplicate property names`).toBe(names.length);
      for (const property of def.properties) {
        // custom-css is consumed directly by resolveStyle, so it maps to none of these.
        if (property.name === CUSTOM_CSS_PROPERTY) continue;
        // snippet-css is a sanitized declaration list merged by resolveStyle (ADR-0007).
        if (property.name === 'snippet-css') continue;
        // Anchor/transform component props are composed by resolveStyle (M6).
        if (
          [
            'anchor', 'offset-x', 'offset-y', 'offset-left', 'offset-right', 'offset-top', 'offset-bottom',
            'translate-x', 'translate-y', 'rotate', 'scale', 'skew-x', 'skew-y',
            // Shape masks + polygon/star geometry are consumed by resolveStyle/resolveAttributes (core/shapes.ts).
            'mask-shape', 'mask-points', 'polygon-sides', 'star-points', 'star-inner', 'shape-cx', 'shape-cy', 'shape-r',
          ].includes(
            property.name,
          )
        ) {
          continue;
        }
        // The component-slot `slot` prop is consumed by component expansion
        // (slotNameOf), not by style/attribute resolution.
        if (def.type === 'component-slot' && property.name === 'slot') continue;
        // Typed link destinations are consumed by the site renderer
        // (SPEC-0006 R1), not by style/attribute resolution.
        if (property.name === 'href-page-id' || property.name === 'href-fragment') continue;
        // Radial placement props are consumed by core/radial.ts (SPEC-0008 A2).
        if (property.name.startsWith('radial-')) continue;
        // Form provider/honeypot are consumed by the site renderer (SPEC-0006 M7.7).
        if (property.name === 'provider' || property.name === 'honeypot') continue;
        // bind-field is consumed by collection template expansion (M10).
        if (property.name === 'bind-field') continue;
        // Pseudo content becomes the CSS `content` declaration (M6 #42).
        if ((def.type === 'pseudo-before' || def.type === 'pseudo-after') && property.name === 'content') continue;
        expect(
          property.css ?? property.attr ?? (property.content ? property.name : undefined),
          `${def.type}.${property.name} must map to css, attr or content`,
        ).toBeTruthy();
      }
      for (const key of Object.keys(def.defaults?.props ?? {})) {
        expect(names, `${def.type} default "${key}" is not a declared property`).toContain(key);
      }
    }
  });

  it('gives every node an Expand (flex-grow) control and zero default spacing', () => {
    for (const def of allNodeDefs()) {
      expect(
        def.properties.some((property) => property.name === 'flex-grow'),
        `${def.type} is missing the universal Expand property`,
      ).toBe(true);
    }
    const heading = createNode('heading');
    const expandStyle = resolveStyle(resolveNodeDef('heading'), heading, {
      ...heading.props,
      'flex-grow': 1,
    });
    expect(expandStyle['flex-grow']).toBe('1');
    expect(createNode('stack').props.padding).toBe('0px');
    expect(createNode('section').props.padding).toBe('0px');
    expect(createNode('page').props.padding).toBe('0px');
  });

  it('paints no opaque default background on elements (text nodes stay transparent)', () => {
    for (const type of ['heading', 'paragraph', 'stack', 'grid', 'section']) {
      const node = createNode(type);
      expect(resolveStyle(resolveNodeDef(type), node)['background-color'], type).not.toBe('#ffffff');
    }
    expect(resolveStyle(resolveNodeDef('heading'), createNode('heading'))['background-color']).toBe('transparent');
    // The page root still owns the canvas background…
    expect(resolveStyle(resolveNodeDef('page'), createNode('page'))['background-color']).toBe('#ffffff');
    // …and an explicit background choice is still emitted.
    const heading = createNode('heading');
    heading.props['background-color'] = '#ffffff';
    expect(resolveStyle(resolveNodeDef('heading'), heading)['background-color']).toBe('#ffffff');
  });

  it('covers landmarks, lists, media, forms and tables via the PropertyDef contract', () => {
    const expectedTags: Record<string, string> = {
      header: 'header',
      nav: 'nav',
      main: 'main',
      footer: 'footer',
      aside: 'aside',
      article: 'article',
      'unordered-list': 'ul',
      'ordered-list': 'ol',
      'list-item': 'li',
      blockquote: 'blockquote',
      divider: 'hr',
      video: 'video',
      audio: 'audio',
      iframe: 'iframe',
      figure: 'figure',
      figcaption: 'figcaption',
      form: 'form',
      label: 'label',
      input: 'input',
      textarea: 'textarea',
      select: 'select',
      option: 'option',
      table: 'table',
      'table-head': 'thead',
      'table-body': 'tbody',
      'table-row': 'tr',
      'table-header-cell': 'th',
      'table-cell': 'td',
    };
    for (const [type, tag] of Object.entries(expectedTags)) {
      expect(getNodeDef(type)?.tag, type).toBe(tag);
    }
    const categories = new Set(allNodeDefs().map((def) => def.category));
    for (const category of ['Structure', 'Forms', 'Tables', 'Media', 'Text']) {
      expect(categories.has(category), category).toBe(true);
    }
  });

  it('creates a node of every type with its defaults applied', () => {
    for (const def of allNodeDefs()) {
      const node = createNode(def.type);
      expect(node.type).toBe(def.type);
      expect(node.name).not.toBe('');
      for (const property of def.properties) {
        expect(node.props, `${def.type}.${property.name}`).toHaveProperty(property.name);
      }
    }
  });

  it('gives every built-in def the Advanced custom-css property', () => {
    for (const def of allNodeDefs()) {
      const prop = def.properties.find((p) => p.name === CUSTOM_CSS_PROPERTY);
      expect(prop, def.type).toBeTruthy();
      expect(prop?.type).toBe('text');
      expect((prop?.usage ?? 0) & PropertyUsage.Advanced).toBeTruthy();
      expect((prop?.usage ?? 0) & PropertyUsage.Editor).toBeTruthy();
      expect(createNode(def.type).props[CUSTOM_CSS_PROPERTY]).toBe('');
    }
  });

  it('marks void and leaf elements as childless and containers as parents', () => {
    for (const type of ['input', 'divider', 'video', 'audio', 'iframe']) {
      expect(getNodeDef(type)?.allowChildren, type).toBe(false);
    }
    for (const type of ['header', 'main', 'form', 'select', 'table', 'unordered-list', 'figure']) {
      expect(getNodeDef(type)?.allowChildren, type).toBe(true);
    }
  });
});
