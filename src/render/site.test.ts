import { describe, expect, it } from 'vitest';
import { createComponentDef, createInstance } from '../core/components';
import { createNode } from '../core/document';
import { createPage, createProject } from '../core/project';
import { setOverride } from '../core/breakpoints';
import { tokenRef } from '../core/tokens';
import type { PropertyValue, SceneNode } from '../core/types';
import { registerBuiltinNodes } from '../elements';
import { unzipBytes, zipFiles } from '../lib/zip';
import { exportSite } from './site';

registerBuiltinNodes();

function heading(text: string, extra: Record<string, unknown> = {}): SceneNode {
  const node = createNode('heading');
  return { ...node, props: { ...node.props, text, ...extra } };
}

function sampleProject() {
  const home = createPage({ id: 'home', name: 'Home', slug: '', title: 'Welcome', description: 'Home desc' });
  const img = { ...createNode('image'), props: { ...createNode('image').props, src: 'assets/hero.jpg', alt: 'Hero' } };
  const styled = setOverride(heading('Styled'), 'tablet', 'font-size', '20px');
  home.root.children = [
    { ...createNode('section'), props: { ...createNode('section').props, 'background-color': tokenRef('color/primary') }, children: [styled, img] },
  ];
  const about = createPage({ id: 'about', name: 'About', slug: 'about', title: 'About us' });
  about.root.children = [heading('About page')];
  const project = createProject({
    id: 'p',
    name: 'Site',
    pages: [{ id: 'home', slug: '' }, { id: 'about', slug: 'about' }],
  });
  project.settings.baseUrl = 'https://example.com/';
  project.assets = [{ path: 'assets/hero.jpg', name: 'hero.jpg', size: 3 }];
  return { project, pages: { home, about }, assets: { 'assets/hero.jpg': new Uint8Array([1, 2, 3]) } };
}

describe('static site export (M4)', () => {
  it('emits page files, shared CSS, assets, robots and sitemap', () => {
    const { project, pages, assets } = sampleProject();
    const { files, warnings } = exportSite(project, pages, assets);
    expect(warnings).toEqual([]);
    expect(files['index.html']).toContain('<title>Welcome</title>');
    expect(files['index.html']).toContain('<meta name="description" content="Home desc" />');
    expect(files['about/index.html']).toContain('<title>About us</title>');
    expect(typeof files['styles.css']).toBe('string');
    expect(files['assets/hero.jpg']).toEqual(assets['assets/hero.jpg']);
    expect(files['robots.txt']).toContain('Sitemap: https://example.com/sitemap.xml');
    expect(files['sitemap.xml']).toContain('<loc>https://example.com/</loc>');
    expect(files['sitemap.xml']).toContain('<loc>https://example.com/about/</loc>');
    expect(files['404.html']).toContain('<title>404 — Site</title>');
  });

  it('renders the page root as the single body element', () => {
    const { project, pages, assets } = sampleProject();
    const { files } = exportSite(project, pages, assets);
    const home = files['index.html'] as string;
    expect(home).toMatch(/<body class="n-home-[^"]*">/);
    expect(home.match(/<body/g)).toHaveLength(1);
    expect(home).toContain('</body>');
  });

  it('links the shared stylesheet and assets relative to each page depth', () => {
    const { project, pages, assets } = sampleProject();
    const { files } = exportSite(project, pages, assets);
    const home = files['index.html'] as string;
    const about = files['about/index.html'] as string;
    expect(home).toContain('href="styles.css"');
    expect(home).toContain('src="assets/hero.jpg"');
    expect(about).toContain('href="../styles.css"');
    expect(home).not.toContain('style="');
  });

  it('puts token vars and breakpoint diffs into styles.css media queries', () => {
    const { project, pages, assets } = sampleProject();
    const { files } = exportSite(project, pages, assets);
    const css = files['styles.css'] as string;
    expect(css).toContain('--color-primary: #7b6cf6;');
    // Base rule for the overridden heading + a tablet media diff only.
    expect(css).toMatch(/\.n-home-[a-z0-9_-]+ \{[^}]*font-size: 40px;/);
    expect(css).toContain('@media (min-width: 768px)');
    expect(css).toMatch(/@media \(min-width: 768px\) \{\s*\.n-home-[a-z0-9_-]+ \{[^}]*font-size: 20px;/);
    // No desktop diff for a tablet-only override (cascades unchanged).
    expect(css).not.toContain('@media (min-width: 1280px)');
  });

  it('every class used in HTML has a rule, and every href/src asset exists in the file set', () => {
    const { project, pages, assets } = sampleProject();
    const { files } = exportSite(project, pages, assets);
    const css = files['styles.css'] as string;
    for (const path of ['index.html', 'about/index.html', '404.html']) {
      const html = files[path] as string;
      for (const match of html.matchAll(/class="(n-[^"]+)"/g)) {
        expect(css).toContain(`.${match[1]} {`);
      }
      for (const match of html.matchAll(/(?:src|href)="((?:\.\.\/)*assets\/[^"]+)"/g)) {
        const resolved = match[1].replace(/^(\.\.\/)+/, '');
        expect(files[resolved], `${path} -> ${match[1]}`).toBeDefined();
      }
    }
  });

  it('warns (but exports) when a referenced local asset is not in the project', () => {
    const { project, pages, assets } = sampleProject();
    delete (assets as Record<string, Uint8Array>)['assets/hero.jpg'];
    project.assets = [];
    const { files, warnings } = exportSite(project, pages, assets);
    expect(files['assets/hero.jpg']).toBeUndefined();
    expect(warnings.some((w) => w.includes('assets/hero.jpg'))).toBe(true);
    expect(files['index.html']).toContain('hero.jpg');
  });

  it('expands components and falls back to first page as index when no home slug exists', () => {
    const cardRoot: SceneNode = {
      ...createNode('section'),
      props: { ...createNode('section').props },
      children: [heading('Card body')],
    };
    const def = createComponentDef({ id: 'card', name: 'Card', root: cardRoot });
    const instance = createInstance(def, { id: 'inst1' });
    const only = createPage({ id: 'only', name: 'Only', slug: 'only', title: 'Only page' });
    only.root.children = [instance];
    const project = createProject({ id: 'p2', name: 'Site2', pages: [{ id: 'only', slug: 'only' }] });
    project.components = [def];
    const { files } = exportSite(project, { only }, {});
    expect(files['index.html']).toContain('Card body');
    expect(files['only/index.html']).toContain('Card body');
    expect(files['index.html']).toContain('href="styles.css"');
    const css = files['styles.css'] as string;
    expect(css).toContain('.n-home-');
    expect(css).toContain('.n-only-');
  });

  it('survives a ZIP round-trip as a standalone file set (M4 exit proof)', () => {
    const { project, pages, assets } = sampleProject();
    const { files } = exportSite(project, pages, assets);
    const unzipped = unzipBytes(zipFiles(files));
    const html = new TextDecoder().decode(unzipped['index.html']);
    expect(html).toContain('href="styles.css"');
    expect(html).toContain('src="assets/hero.jpg"');
    expect(unzipped['styles.css']).toBeDefined();
    expect(unzipped['assets/hero.jpg']).toEqual(new Uint8Array([1, 2, 3]));
    expect(new TextDecoder().decode(unzipped['about/index.html'])).toContain('href="../styles.css"');
  });

  it('drops javascript: URLs and CSS-breakout declarations with warnings (review majors)', () => {
    const { project, pages, assets } = sampleProject();
    const evilLink = {
      ...createNode('link'),
      props: { ...createNode('link').props, text: 'Click', href: '  javascript:alert(1)' },
    };
    const evilStyle = heading('Evil', { 'font-size': '20px; } body { background: red' });
    pages.home.root.children = [evilLink, evilStyle];
    const { files, warnings } = exportSite(project, pages, assets);
    const html = files['index.html'] as string;
    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="#"');
    expect(warnings.some((w) => w.includes('unsafe URL'))).toBe(true);
    const css = files['styles.css'] as string;
    expect(css).not.toContain('body { background:');
    expect(warnings.some((w) => w.includes('unsafe CSS'))).toBe(true);
  });

  it('absolutizes og:image against baseUrl and relativizes form actions', () => {
    const { project, pages, assets } = sampleProject();
    pages.home.socialImage = 'assets/hero.jpg';
    const form = {
      ...createNode('form'),
      props: { ...createNode('form').props, action: 'assets/hero.jpg' },
    };
    pages.about.root.children = [form];
    const { files } = exportSite(project, pages, assets);
    expect(files['index.html'] as string).toContain('og:image" content="https://example.com/assets/hero.jpg"');
    expect(files['about/index.html'] as string).toContain('action="../assets/hero.jpg"');
  });

  it('throws on sanitized class collisions (a-b slug vs a/b slug)', () => {
    const p1 = createPage({ id: 'p1', name: 'P1', slug: 'a-b', title: 'P1' });
    const p2 = createPage({ id: 'p2', name: 'P2', slug: 'a/b', title: 'P2' });
    p1.root.children = [{ ...heading('One'), id: 'shared-node' }];
    p2.root.children = [{ ...heading('Two'), id: 'shared-node' }];
    const project = createProject({ id: 'px', name: 'X', pages: [{ id: 'p1', slug: 'a-b' }, { id: 'p2', slug: 'a/b' }] });
    expect(() => exportSite(project, { p1, p2 }, {})).toThrow(/class collision/);
  });

  it('emits depth-2 relative paths and a rule for unstyled nodes', () => {
    const deep = createPage({ id: 'deep', name: 'Deep', slug: 'blog/post', title: 'Deep' });
    const bare: SceneNode = { id: 'bare1', type: 'span', name: 'Bare', props: { text: 'bare' }, children: [] };
    deep.root.children = [bare];
    const project = createProject({ id: 'pd', name: 'D', pages: [{ id: 'deep', slug: 'blog/post' }] });
    const { files } = exportSite(project, { deep }, {});
    const html = files['blog/post/index.html'] as string;
    expect(html).toContain('href="../../styles.css"');
    expect(files['styles.css'] as string).toContain('.n-blog-post-bare1 {');
  });

  it('omits sitemap when baseUrl is absent or invalid', () => {
    const { project, pages, assets } = sampleProject();
    project.settings.baseUrl = 'not a url';
    const { files } = exportSite(project, pages, assets);
    expect(files['sitemap.xml']).toBeUndefined();
    expect(files['robots.txt']).not.toContain('Sitemap:');
  });
});

describe('typed link destinations (M7 SPEC-0006 R1/R2)', () => {
  function linkNode(extra: Record<string, string> = {}): SceneNode {
    const node = createNode('link');
    return { ...node, props: { ...node.props, ...extra } };
  }

  it('resolves page-id links depth-correctly and survives slug renames', () => {
    const { project, pages, assets } = sampleProject();
    const post = createPage({ id: 'post', name: 'Post', slug: 'blog/post', title: 'Post' });
    post.root.children = [linkNode({ 'href-page-id': 'about' }), linkNode({ 'href-page-id': 'home' })];
    pages.home.root.children = [linkNode({ 'href-page-id': 'about' })];
    project.pages.push({ id: 'post', slug: 'blog/post' });
    // Rename-safe: the stored value is the page id, so a slug change in both
    // the entry and the page file re-resolves at export with no link edits.
    project.pages[1].slug = 'company';
    pages.about.slug = 'company';
    const allPages = { ...pages, post };
    const { files, warnings } = exportSite(project, allPages, assets);
    expect(warnings).toEqual([]);
    expect(files['index.html'] as string).toContain('href="company/index.html"');
    const postHtml = files['blog/post/index.html'] as string;
    expect(postHtml).toContain('href="../../company/index.html"');
    expect(postHtml).toContain('href="../../index.html"');
  });

  it('emits element ids, resolves fragments and warns on missing targets', () => {
    const { project, pages, assets } = sampleProject();
    const section = {
      ...createNode('section'),
      props: { ...createNode('section').props, id: 'team' },
      children: [heading('Team')],
    };
    pages.home.root.children = [
      section,
      linkNode({ 'href-page-id': 'about', 'href-fragment': 'crew' }),
      linkNode({ 'href-fragment': 'team' }),
      linkNode({ 'href-page-id': 'about', 'href-fragment': 'missing' }),
    ];
    pages.about.root.children = [heading('About page', { id: 'crew' })];
    const { files, warnings } = exportSite(project, pages, assets);
    const home = files['index.html'] as string;
    expect(home).toContain('id="team"');
    expect(home).toContain('href="about/index.html#crew"');
    expect(home).toContain('href="#team"');
    expect(home).toContain('href="about/index.html#missing"');
    expect(warnings.some((w) => w.includes('"#missing"') && w.includes('about'))).toBe(true);
    expect(files['about/index.html'] as string).toContain('id="crew"');
  });

  it('warns and falls back to "#" for a missing target page', () => {
    const { project, pages, assets } = sampleProject();
    pages.home.root.children = [linkNode({ 'href-page-id': 'ghost' })];
    const { files, warnings } = exportSite(project, pages, assets);
    expect(files['index.html'] as string).toContain('href="#"');
    expect(warnings.some((w) => w.includes('missing page "ghost"'))).toBe(true);
  });

  it('marks self-links aria-current and leaves legacy external hrefs verbatim', () => {
    const { project, pages, assets } = sampleProject();
    pages.about.root.children = [
      heading('About page'),
      linkNode({ 'href-page-id': 'about' }),
      linkNode({ href: 'https://example.com/x' }),
    ];
    const { files, warnings } = exportSite(project, pages, assets);
    const about = files['about/index.html'] as string;
    expect(about).toContain('aria-current="page"');
    expect(about).toContain('href="https://example.com/x"');
    expect(warnings).toEqual([]);
  });
});

describe('export safety parity + head depth (M7.1)', () => {
  it('relativises srcset candidates and drops unsafe ones with a warning', () => {
    const { project, pages, assets } = sampleProject();
    const img = {
      ...createNode('image'),
      props: {
        ...createNode('image').props,
        src: 'assets/hero.jpg',
        srcset: 'assets/hero.jpg 1x, assets/hero.jpg 2x, javascript:alert(1) 3x',
      },
    };
    pages.about.root.children = [heading('About page'), img];
    const { files, warnings } = exportSite(project, pages, assets);
    const about = files['about/index.html'] as string;
    expect(about).toContain('srcset="../assets/hero.jpg 1x, ../assets/hero.jpg 2x"');
    expect(about).not.toContain('javascript:');
    expect(warnings.some((w) => w.includes('srcset candidate'))).toBe(true);
  });

  it('gates data: URLs by tag: SVG allowed as img, blocked on embed', () => {
    const { project, pages, assets } = sampleProject();
    const svg = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
    const img = { ...createNode('image'), props: { ...createNode('image').props, src: svg, alt: 'Icon' } };
    const embed = { ...createNode('embed'), props: { ...createNode('embed').props, src: svg } };
    pages.home.root.children = [img, embed];
    const { files, warnings } = exportSite(project, pages, assets);
    const home = files['index.html'] as string;
    expect(home).toContain(`src="${svg}"`);
    expect(home).toContain('src="#"');
    expect(warnings.some((w) => w.includes('Dropped unsafe URL'))).toBe(true);
  });

  it('relativises navigate-to-asset URLs from the page depth', () => {
    const { project, pages, assets } = sampleProject();
    const button = {
      ...createNode('button'),
      actions: [{ id: 'a1', trigger: 'click' as const, kind: 'navigate' as const, url: 'assets/hero.jpg' }],
    };
    pages.about.root.children = [heading('About page'), button];
    const { files } = exportSite(project, pages, assets);
    expect(files['runtime.js'] as string).toContain('"href":"../assets/hero.jpg"');
  });

  it('emits canonical/OG head tags, trims title fallback, suppresses 404 copy', () => {
    const { project, pages, assets } = sampleProject();
    project.settings.description = 'Site-wide description';
    project.settings.favicon = 'javascript:alert(1)';
    pages.home.title = '';
    const { files } = exportSite(project, pages, assets);
    const home = files['index.html'] as string;
    expect(home).toContain('<title>Home</title>');
    expect(home).toContain('<link rel="canonical" href="https://example.com/" />');
    expect(home).toContain('<meta property="og:title" content="Home" />');
    expect(home).toContain('<meta property="og:type" content="website" />');
    expect(home).toContain('<meta property="og:url" content="https://example.com/" />');
    expect(home).not.toContain('rel="icon"');
    const about = files['about/index.html'] as string;
    expect(about).toContain('<link rel="canonical" href="https://example.com/about/" />');
    expect(about).toContain('<meta name="description" content="Site-wide description" />');
    const notFound = files['404.html'] as string;
    expect(notFound).toContain('<meta name="robots" content="noindex" />');
    expect(notFound).not.toContain('rel="canonical"');
    expect(notFound).not.toContain('Home desc');
  });
});

describe('print pages in site export (SPEC-0007 R9 guard)', () => {
  it('excludes print designs from the site tree and sitemap', () => {
    const { project, pages, assets } = sampleProject();
    const flyer = createPage({
      id: 'flyer',
      name: 'Gig flyer',
      slug: 'gig-flyer',
      title: 'Gig flyer',
      kind: 'print',
      printFormat: { widthMm: 210, heightMm: 297, orientation: 'portrait', marginMm: 10 },
    });
    project.pages.push({ id: 'flyer', slug: 'gig-flyer' });
    const { files } = exportSite(project, { ...pages, flyer }, assets);
    expect(files['gig-flyer/index.html']).toBeUndefined();
    expect(files['sitemap.xml'] as string).not.toContain('gig-flyer');
    expect(files['index.html'] as string).toContain('<title>Welcome</title>');
  });

  it('throws for a project with no web pages', () => {
    const flyer = createPage({
      id: 'flyer',
      name: 'Gig flyer',
      slug: 'gig-flyer',
      title: 'Gig flyer',
      kind: 'print',
      printFormat: { widthMm: 210, heightMm: 297, orientation: 'portrait', marginMm: 10 },
    });
    const project = createProject({
      id: 'p',
      name: 'Prints only',
      pages: [{ id: 'flyer', slug: 'gig-flyer' }],
    });
    expect(() => exportSite(project, { flyer }, {})).toThrow(/no web pages/);
  });
});

describe('shared chrome (SPEC-0006 R4)', () => {
  it('composes header/footer around every web page, honours opt-out, resolves chrome links per depth', () => {
    const { project, pages, assets } = sampleProject();
    const link = {
      ...createNode('link'),
      props: { ...createNode('link').props, 'href-page-id': 'home' },
    };
    const nav = {
      ...createNode('nav'),
      props: { ...createNode('nav').props, 'aria-label': 'Primary' },
      children: [link],
    };
    const headerDef = createComponentDef({
      id: 'site-header',
      name: 'Site header',
      root: { ...createNode('section'), children: [heading('Site header'), nav] },
    });
    const footerDef = createComponentDef({
      id: 'site-footer',
      name: 'Site footer',
      root: { ...createNode('section'), children: [heading('Footer text')] },
    });
    project.components = [headerDef, footerDef];
    project.chrome = { headerId: 'site-header', footerId: 'site-footer' };
    pages.about.chrome = { footer: false };

    const { files, warnings } = exportSite(project, pages, assets);
    expect(warnings).toEqual([]);
    const home = files['index.html'] as string;
    expect(home).toContain('Site header');
    expect(home).toContain('Footer text');
    expect(home).toContain('aria-label="Primary"');
    expect(home).toContain('href="index.html"');
    const about = files['about/index.html'] as string;
    expect(about).toContain('Site header');
    expect(about).not.toContain('Footer text');
    expect(about).toContain('href="../index.html"');
  });

  it('warns and skips unknown chrome components', () => {
    const { project, pages, assets } = sampleProject();
    project.chrome = { headerId: 'missing-def' };
    const { files, warnings } = exportSite(project, pages, assets);
    expect(files['index.html']).toBeDefined();
    expect(warnings.some((w) => w.includes('Chrome component "missing-def" was not found'))).toBe(true);
  });
});

describe('form presets + publish warnings (SPEC-0006 M7.7)', () => {
  function formPage(formProps: Record<string, PropertyValue>, children: SceneNode[]) {
    const { project, pages, assets } = sampleProject();
    const form = {
      ...createNode('form'),
      id: 'f1',
      props: { ...createNode('form').props, ...formProps },
      children,
    };
    pages.home.root.children = [form];
    return { project, pages, assets, form };
  }

  it('emits Netlify Forms markup with generated name, form-name and honeypot', () => {
    const email = {
      ...createNode('input'),
      props: { ...createNode('input').props, id: 'email', name: 'email', type: 'email', required: true },
    };
    const { project, pages, assets } = formPage(
      { provider: 'netlify', method: 'post', honeypot: true },
      [email],
    );
    const { files } = exportSite(project, pages, assets);
    const home = files['index.html'] as string;
    expect(home).toContain('data-netlify="true"');
    expect(home).toContain('name="form-f1"');
    expect(home).toContain('<input type="hidden" name="form-name" value="form-f1" />');
    expect(home).toContain('data-honeypot="bot-field"');
    expect(home).toContain('<input type="hidden" name="bot-field" />');
    expect(home).toContain('required=""');
  });

  it('emits Formspree honeypot without Netlify attrs; generic injects nothing', () => {
    const spree = formPage(
      { provider: 'formspree', method: 'post', action: 'https://formspree.io/f/x', honeypot: true },
      [],
    );
    const spreeHtml = exportSite(spree.project, spree.pages, spree.assets).files['index.html'] as string;
    expect(spreeHtml).toContain('name="_gotcha"');
    expect(spreeHtml).not.toContain('data-netlify');
    expect(spreeHtml).not.toContain('form-name');

    const generic = formPage({ provider: 'generic', method: 'post', action: '/thanks/' }, []);
    const genericHtml = exportSite(generic.project, generic.pages, generic.assets).files['index.html'] as string;
    expect(genericHtml).not.toContain('form-name');
    expect(genericHtml).not.toContain('_gotcha');
  });

  it('warns on duplicate ids, dangling labels, unlabeled controls and heading skips', () => {
    const dup = (id: string) => ({
      ...createNode('heading'),
      props: { ...createNode('heading').props, id, text: 'H' },
    });
    const label = {
      ...createNode('label'),
      props: { ...createNode('label').props, for: 'ghost', text: 'Missing' },
    };
    const unlabeled = {
      ...createNode('input'),
      props: { ...createNode('input').props, name: 'email', type: 'email' },
    };
    const h = (level: string) => ({ ...createNode(level), props: { ...createNode(level).props, text: 'H' } });
    const { project, pages, assets } = formPage({}, [
      dup('dup'),
      { ...createNode('heading'), props: { ...createNode('heading').props, id: 'dup' } },
      label,
      unlabeled,
      h('heading'),
      { ...createNode('heading-4'), props: { ...createNode('heading-4').props, text: 'H4' } },
      h('heading-1'),
      h('heading-1'),
      createNode('main'),
      createNode('main'),
    ]);
    const { warnings } = exportSite(project, pages, assets);
    expect(warnings.some((w) => w.includes('Duplicate element id "dup"'))).toBe(true);
    expect(warnings.some((w) => w.includes('missing control id "ghost"'))).toBe(true);
    expect(warnings.some((w) => w.includes('no associated label'))).toBe(true);
    expect(warnings.some((w) => w.includes('Heading level skips'))).toBe(true);
    expect(warnings.some((w) => w.includes('2 <h1> elements'))).toBe(true);
    expect(warnings.some((w) => w.includes('2 <main> elements'))).toBe(true);
  });
});

describe('rich text inline runs (SPEC-0006 R19)', () => {
  it('renders parent text then phrasing runs once, in order, inside the text container', () => {
    const { project, pages, assets } = sampleProject();
    const para = createNode('paragraph');
    const strong = { ...createNode('strong'), props: { ...createNode('strong').props, text: 'bold' } };
    const em = { ...createNode('em'), props: { ...createNode('em').props, text: 'italic' } };
    para.children = [{ ...strong, children: [em] }];
    para.props = { ...para.props, text: 'Lead ' };
    pages.home.root.children = [para];

    const { files } = exportSite(project, pages, assets);
    const home = files['index.html'] as string;

    expect(home).toContain('<p ');
    // Mixed content: parent text and each run appear exactly once, in order.
    expect(home.match(/Lead /g)).toHaveLength(1);
    expect(home.match(/bold/g)).toHaveLength(1);
    expect(home.match(/italic/g)).toHaveLength(1);
    expect(home.indexOf('Lead ')).toBeLessThan(home.indexOf('bold'));
    expect(home.indexOf('bold')).toBeLessThan(home.indexOf('italic'));
    // Inline, not block: no newline+indent between the runs.
    expect(home).toContain('Lead <strong');
    expect(home).toContain('<em ');
  });

  it('leaves a plain text paragraph byte-identical (no inline wrapper)', () => {
    const { project, pages, assets } = sampleProject();
    const para = createNode('paragraph');
    para.props = { ...para.props, text: 'Just words' };
    pages.home.root.children = [para];

    const { files } = exportSite(project, pages, assets);
    const home = files['index.html'] as string;
    // Same block layout as before inline runs existed: text on its own line.
    expect(home).toMatch(/<p [^>]*>\r?\n\s+Just words\r?\n\s+<\/p>/);
    expect(home).not.toContain('<strong');
  });
});

describe('custom-code snippets (SPEC-0006 R22, ADR-0007)', () => {
  it('exports sanitized snippet markup and CSS, never scripts or handlers', () => {
    const { project, pages, assets } = sampleProject();
    const snippet = createNode('html-snippet');
    snippet.props = {
      ...snippet.props,
      html: '<p class="note">Safe <strong>bold</strong></p><script>alert(1)</script><a href="javascript:alert(2)" onclick="x()">bad</a>',
      'snippet-css': 'color: red; background: url(https://evil.test/x);',
    };
    pages.home.root.children = [snippet];

    const { files } = exportSite(project, pages, assets);
    const home = files['index.html'] as string;

    expect(home).toContain('<p class="note">Safe <strong>bold</strong></p>');
    expect(home).not.toContain('alert(1)');
    expect(home).not.toContain('javascript:');
    expect(home).not.toContain('onclick');
    const styles = files['styles.css'] as string;
    expect(styles).toContain('color: red');
    expect(styles).not.toContain('evil.test');
    expect(styles).not.toContain('url(');
  });
});
