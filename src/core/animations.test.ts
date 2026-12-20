import { describe, expect, it } from 'vitest';
import { registerBuiltinNodes } from '../elements';
import {
  applyEasing,
  interpolateValue,
  sampleClip,
  sampleTrack,
  validateAnimationClip,
  wrapClipTime,
} from './animations';
import { createNode } from './document';
import { createPage, createProject } from './project';
import { exportPrintPage, exportSite } from '../render/site';
import { parsePage, serializePage } from './serialize';
import { tokenRef } from './tokens';
import type { AnimationClip, PropertyValue } from './types';

registerBuiltinNodes();

const clip: AnimationClip = {
  id: 'intro',
  name: 'Intro',
  duration: 2,
  loop: true,
  autoplay: true,
  tracks: [
    {
      id: 't1',
      nodeId: 'n1',
      property: 'opacity',
      keys: [
        { at: 0, value: 0 },
        { at: 1, value: 1, easing: 'ease-in' },
        { at: 2, value: 0.5 },
      ],
    },
    {
      id: 't2',
      nodeId: 'n1',
      property: 'background-color',
      keys: [
        { at: 0, value: '#000000' },
        { at: 2, value: '#ffffff' },
      ],
    },
    {
      id: 't3',
      nodeId: 'other',
      property: 'width',
      keys: [{ at: 0, value: '10px' }],
    },
  ],
};

describe('easing + interpolation', () => {
  it('applies CSS cubic-bezier easings with endpoints fixed', () => {
    expect(applyEasing('linear', 0.3)).toBeCloseTo(0.3);
    expect(applyEasing('ease-in-out', 0)).toBe(0);
    expect(applyEasing('ease-in-out', 1)).toBe(1);
    expect(applyEasing('ease-in-out', 0.5)).toBeCloseTo(0.5, 5);
    expect(applyEasing('ease-in', 0.5)).toBeLessThan(0.5);
    expect(applyEasing('ease-out', 0.5)).toBeGreaterThan(0.5);
    expect(applyEasing(undefined, 2)).toBe(1);
  });

  it('builds WAAPI keyframes with camelCase props, offsets and segment easing', async () => {
    const { trackKeyframes } = await import('./animations');
    const frames = trackKeyframes(
      {
        id: 't',
        nodeId: 'n',
        property: 'background-color',
        keys: [
          { at: 0, value: '#000000', easing: 'ease-in' },
          { at: 1, value: '#ffffff' },
          { at: 2, value: tokenRef('color/primary'), easing: 'ease-out' },
        ],
      },
      'background-color',
      2,
    );
    expect(frames[0]).toEqual({ offset: 0, backgroundColor: '#000000', easing: 'ease-in' });
    expect(frames[1]).toEqual({ offset: 0.5, backgroundColor: '#ffffff' });
    expect(frames[2]).toEqual({ offset: 1, backgroundColor: 'var(--color-primary)' });
  });

  it('interpolates numbers, same-unit lengths and colours; steps the rest', () => {
    expect(interpolateValue(10, 20, 0.25)).toBe(12.5);
    expect(interpolateValue('10px', '20px', 0.5)).toBe('15px');
    expect(interpolateValue('0%', '100%', 0.25)).toBe('25%');
    expect(interpolateValue('#000000', '#ffffff', 0.5)).toBe('rgb(128, 128, 128)');
    expect(interpolateValue('block', 'none', 0.5)).toBe('block');
    expect(interpolateValue('block', 'none', 1)).toBe('none');
    expect(interpolateValue('10px', '2em', 0.5)).toBe('10px');
    expect(interpolateValue(tokenRef('color/a'), tokenRef('color/a'), 0.5)).toEqual(tokenRef('color/a'));
  });
});

describe('sampleTrack / sampleClip', () => {
  it('clamps outside the key range and eases per segment', () => {
    const track = clip.tracks[0];
    expect(sampleTrack(track, -1)).toBe(0);
    expect(sampleTrack(track, 99)).toBe(0.5);
    expect(sampleTrack(track, 0.5)).toBeCloseTo(0.5); // linear segment 0->1 at 0.5s
    // Segment 1s->2s starts with ease-in on the 1s key: progress lags the
    // linear midpoint (0.75), so the value stays closer to 1.
    const mid = sampleTrack(track, 1.5) as number;
    expect(mid).toBeGreaterThan(0.75);
    expect(mid).toBeLessThan(1);
  });

  it('sorts unsorted keys and resolves token refs through the resolver', () => {
    const track = {
      ...clip.tracks[1],
      keys: [
        { at: 2, value: tokenRef('color/primary') },
        { at: 0, value: tokenRef('color/bg') },
      ],
    };
    const resolve = (v: PropertyValue): PropertyValue =>
      v !== null && typeof v === 'object' ? (v.token === 'color/primary' ? '#ffffff' : '#000000') : v;
    expect(sampleTrack(track, 1, resolve)).toBe('rgb(128, 128, 128)');
  });

  it('samples only tracks for the node and wraps loop time', () => {
    const sampled = sampleClip(clip, 'n1', 1);
    expect(sampled.opacity).toBe(1);
    expect(sampled['background-color']).toBe('rgb(128, 128, 128)');
    expect(sampled.width).toBeUndefined();
    expect(wrapClipTime(clip, 2.5)).toBe(0.5);
    expect(wrapClipTime({ ...clip, loop: false }, 2.5)).toBe(2);
  });
});

describe('validateAnimationClip', () => {
  it('accepts a well-formed clip and rejects structural problems', () => {
    expect(() => validateAnimationClip(clip)).not.toThrow();
    expect(() => validateAnimationClip({ ...clip, duration: 0 })).toThrow(/positive duration/);
    expect(() =>
      validateAnimationClip({
        ...clip,
        tracks: [{ ...clip.tracks[0], keys: [{ at: 3, value: 1 }] }],
      }),
    ).toThrow(/outside clip/);
    expect(() =>
      validateAnimationClip({
        ...clip,
        tracks: [clip.tracks[0], clip.tracks[0]],
      }),
    ).toThrow(/Duplicate animation track/);
    expect(() =>
      validateAnimationClip({
        ...clip,
        tracks: [{ ...clip.tracks[0], keys: [] }],
      }),
    ).toThrow(/at least one key/);
  });
});

describe('animation serialization (SPEC-0008 A3)', () => {
  it('round-trips clips and rejects malformed files', () => {
    const page = createPage({ name: 'Home', slug: '' });
    page.animations = [clip];
    const parsed = parsePage(serializePage(page));
    expect(parsed.animations).toEqual([clip]);
    expect(serializePage(parsed)).toBe(serializePage(page));

    const mutate = (fn: (data: Record<string, unknown>) => void) => {
      const data = JSON.parse(serializePage(page)) as Record<string, unknown>;
      fn(data);
      return JSON.stringify(data);
    };
    expect(() =>
      parsePage(mutate((d) => { (d.animations as Record<string, unknown>[])[0].duration = 'soon'; })),
    ).toThrow(/duration/);
    type MutableClip = { tracks: { keys: { at?: unknown; easing?: unknown }[] }[] };
    const firstClip = (d: Record<string, unknown>) => (d.animations as MutableClip[])[0];
    expect(() =>
      parsePage(mutate((d) => { firstClip(d).tracks[0].keys[0].at = 99; })),
    ).toThrow(/outside clip/);
    expect(() =>
      parsePage(mutate((d) => { firstClip(d).tracks[0].keys[0].easing = 'bounce'; })),
    ).toThrow(/easing/);
  });

  it('keeps animation-free pages byte-identical (no animations key)', () => {
    const page = createPage({ name: 'Plain', slug: 'plain' });
    expect(serializePage(page)).not.toContain('"animations"');
  });

  it('animatableProperties exposes CSS-mapped props only', async () => {
    const { animatableProperties } = await import('./animations');
    const heading = createNode('heading');
    const names = animatableProperties(heading).map((p) => p.name);
    expect(names).toContain('font-size');
    expect(names).not.toContain('text');
  });
});

describe('CSS keyframe export (SPEC-0008 A5)', () => {
  function siteWithClip(clipOverrides: Partial<AnimationClip> = {}) {
    const heading = { ...createNode('heading'), id: 'h1', props: { ...createNode('heading').props, text: 'Hi' } };
    const page = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home' });
    page.root.children = [heading];
    page.animations = [
      {
        id: 'intro',
        name: 'Intro',
        duration: 2,
        loop: false,
        autoplay: true,
        tracks: [
          {
            id: 't1',
            nodeId: 'h1',
            property: 'font-size',
            keys: [
              { at: 0, value: '40px', easing: 'ease-in' },
              { at: 2, value: '20px' },
            ],
          },
          {
            id: 't2',
            nodeId: 'h1',
            property: 'color',
            keys: [
              { at: 0, value: tokenRef('color/bg') },
              { at: 1, value: tokenRef('color/primary') },
            ],
          },
        ],
        ...clipOverrides,
      },
    ];
    const project = createProject({ id: 'p', name: 'S', pages: [{ id: 'home', slug: '' }] });
    return { project, page };
  }

  it('emits merged keyframes, autoplay binding and reduced-motion override, zero JS', () => {
    const { project, page } = siteWithClip();
    const { files } = exportSite(project, { home: page }, {});
    const css = files['styles.css'] as string;
    expect(css).toContain('@keyframes wb-intro-n-home-h1');
    expect(css).toContain('font-size: 40px;');
    expect(css).toContain('animation-timing-function: ease-in;');
    expect(css).toContain('color: var(--color-bg);');
    expect(css).toContain('50% {');
    expect(css).toContain('animation: wb-intro-n-home-h1 2s 1;');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('.n-home-h1 {\n    animation: none;');
    expect(files['runtime.js']).toBeUndefined();
  });

  it('emits keyframes without binding for non-autoplay clips; loop uses infinite', () => {
    const dormant = siteWithClip({ autoplay: false });
    const css1 = exportSite(dormant.project, { home: dormant.page }, {}).files['styles.css'] as string;
    expect(css1).toContain('@keyframes wb-intro-n-home-h1');
    expect(css1).not.toContain('animation: wb-intro-n-home-h1');
    expect(css1).not.toContain('prefers-reduced-motion');

    const looping = siteWithClip({ loop: true });
    const css2 = exportSite(looping.project, { home: looping.page }, {}).files['styles.css'] as string;
    expect(css2).toContain('animation: wb-intro-n-home-h1 2s infinite;');
  });

  it('emits play-animation runtime entries with WAAPI keyframes; missing clip warns', () => {
    const { project, page } = siteWithClip();
    const button = {
      ...createNode('button'),
      actions: [{ id: 'a1', trigger: 'click' as const, kind: 'play-animation' as const, targetId: 'intro' }],
    };
    page.root.children = [...page.root.children, button];
    const { files } = exportSite(project, { home: page }, {});
    const runtime = files['runtime.js'] as string;
    expect(runtime).toContain('"kind":"play-animation"');
    expect(runtime).toContain('"color":"var(--color-bg)"');
    expect(runtime).toContain('"offset":0.5');
    expect(runtime).toContain('"duration":2000');

    const orphan = siteWithClip();
    orphan.page.root.children = [
      ...orphan.page.root.children,
      {
        ...createNode('button'),
        actions: [{ id: 'a9', trigger: 'click' as const, kind: 'play-animation' as const, targetId: 'nope' }],
      },
    ];
    const exported = exportSite(orphan.project, { home: orphan.page }, {});
    expect(exported.files['runtime.js']).toBeUndefined();
    expect(exported.warnings.some((w) => w.includes('missing clip "nope"'))).toBe(true);
  });

  it('wires the carousel preset into runtime entries with loop, dots and index', async () => {
    const { createPreset } = await import('../elements/presets');
    const carousel = createPreset('carousel');
    const page = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home' });
    page.root.children = [carousel];
    const project = createProject({ id: 'p', name: 'S', pages: [{ id: 'home', slug: '' }] });
    const { files } = exportSite(project, { home: page }, {});
    const runtime = files['runtime.js'] as string;
    expect(runtime).toContain('"kind":"carousel-next"');
    expect(runtime).toContain('"kind":"carousel-prev"');
    expect(runtime).toContain('"kind":"carousel-go-to"');
    expect(runtime).toContain('"loop":true');
    expect(runtime).toContain('"index":2');
    expect(runtime).toContain('"selector":".n-home-');
    // index survives serialization
    const parsed = parsePage(serializePage(page));
    const actions: unknown[] = [];
    const collect = (n: (typeof parsed.root.children)[number]): void => {
      actions.push(...(n.actions ?? []));
      n.children.forEach(collect);
    };
    parsed.root.children.forEach(collect);
    expect(actions).toContainEqual(expect.objectContaining({ kind: 'carousel-go-to', index: 1 }));
  });

  it('suppresses animations in print export', () => {
    const print = createPage({
      id: 'flyer',
      name: 'Flyer',
      slug: 'flyer',
      title: 'Flyer',
      kind: 'print',
      printFormat: { widthMm: 210, heightMm: 297, orientation: 'portrait', marginMm: 10 },
    });
    const heading = { ...createNode('heading'), id: 'h1', props: { ...createNode('heading').props, text: 'Hi' } };
    print.root.children = [heading];
    print.animations = [
      {
        id: 'intro',
        name: 'Intro',
        duration: 1,
        loop: false,
        autoplay: true,
        tracks: [{ id: 't1', nodeId: 'h1', property: 'opacity', keys: [{ at: 0, value: 0 }, { at: 1, value: 1 }] }],
      },
    ];
    const project = createProject({ id: 'p', name: 'S', pages: [{ id: 'flyer', slug: 'flyer' }] });
    const { html } = exportPrintPage(project, print, {});
    expect(html).not.toContain('@keyframes wb-');
    expect(html).not.toContain('animation: wb-');
  });
});
