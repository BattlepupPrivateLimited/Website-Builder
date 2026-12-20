import { describe, expect, it } from 'vitest';
import { createComponentDef } from './components';
import { createPage, createProject } from './project';
import { parseProject, serializeProject } from './serialize';
import { countStylePresetUses } from './style-presets';
import { tokenRef } from './tokens';
import type { PageFile, SceneNode, StylePreset } from './types';

function node(partial: Partial<SceneNode>): SceneNode {
  return { id: 'n', type: 'button', name: 'N', props: {}, children: [], ...partial };
}

const primaryButton: StylePreset = {
  id: 'btn-primary',
  name: 'Primary button',
  elementType: 'button',
  props: { 'background-color': tokenRef('color/primary'), color: '#ffffff', 'border-radius': '8px' },
  stateProps: { hover: { 'background-color': '#000000' } },
};

function fixture() {
  const home = createPage({ id: 'home', name: 'Home', slug: '' });
  home.root.children = [
    node({
      id: 'b1',
      props: { 'background-color': tokenRef('color/primary'), color: '#ffffff', 'border-radius': '8px' },
      stateProps: { hover: { 'background-color': '#000000' } },
    }),
    node({ id: 'b2', props: { 'background-color': tokenRef('color/primary') } }),
    node({ id: 'h1', type: 'heading', props: { 'background-color': tokenRef('color/primary'), color: '#ffffff', 'border-radius': '8px' } }),
  ];
  const def = createComponentDef({
    id: 'card',
    name: 'Card',
    root: node({ id: 'def-b', props: { 'background-color': tokenRef('color/primary'), color: '#ffffff', 'border-radius': '8px' } }),
  });
  const project = createProject({
    id: 'p',
    name: 'S',
    pages: [{ id: 'home', slug: '' }],
  });
  project.components = [def];
  project.stylePresets = [primaryButton];
  const pages: Record<string, PageFile> = { home };
  return { project, pages };
}

describe('countStylePresetUses (SPEC-0006 R18)', () => {
  it('counts exact bundle matches across pages and component definitions', () => {
    const { project, pages } = fixture();
    // b1 matches incl. hover state; def-b matches base bundle (state not
    // required... it has none, so the hover requirement fails it) — count 1.
    expect(countStylePresetUses(project, pages, primaryButton)).toBe(1);
    const baseOnly: StylePreset = { ...primaryButton, id: 'x', stateProps: undefined };
    expect(countStylePresetUses(project, pages, baseOnly)).toBe(2);
  });
});

describe('style preset serialization', () => {
  it('round-trips presets and omits the key when empty', () => {
    const { project } = fixture();
    const parsed = parseProject(serializeProject(project));
    expect(parsed.stylePresets).toEqual([primaryButton]);
    expect(serializeProject(parsed)).toBe(serializeProject(project));

    const bare = createProject({ id: 'p2', name: 'Bare', pages: [] });
    expect(serializeProject(bare)).not.toContain('"stylePresets"');
  });

  it('rejects duplicate preset ids and malformed props', () => {
    const { project } = fixture();
    const mutate = (fn: (data: Record<string, unknown>) => void) => {
      const data = JSON.parse(serializeProject(project)) as Record<string, unknown>;
      fn(data);
      return JSON.stringify(data);
    };
    expect(() =>
      parseProject(mutate((d) => { (d.stylePresets as unknown[]).push({ ...(d.stylePresets as object[])[0] }); })),
    ).toThrow(/duplicate style preset id/);
    expect(() =>
      parseProject(mutate((d) => { ((d.stylePresets as Record<string, unknown>[])[0]).elementType = 42; })),
    ).toThrow(/elementType/);
  });
});
