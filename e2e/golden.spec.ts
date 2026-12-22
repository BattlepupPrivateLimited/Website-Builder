import { expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { createComponentDef } from '../src/core/components';
import { createNode } from '../src/core/document';
import { createPage, createProject } from '../src/core/project';
import type { SceneNode } from '../src/core/types';
import { registerBuiltinNodes } from '../src/elements';

registerBuiltinNodes();

function seedData(children: SceneNode[]): { project: unknown; pages: unknown } {
  const home = createPage({ name: 'Home', slug: '', title: 'Home' });
  const root = { ...createNode('page'), children };
  const pageFile = { ...home, root };
  const project = createProject({ name: 'E2E', pages: [{ id: home.id, slug: '' }] });
  return { project, pages: { [home.id]: pageFile } };
}

async function gotoSeeded(page: Page, children: SceneNode[] = []) {
  const data = seedData(children);
  await page.addInitScript((seed) => {
    localStorage.setItem('website-builder:project-v2', JSON.stringify(seed));
  }, data);
  await page.goto('/');
  await expect(page.getByText('Website Builder', { exact: true })).toBeVisible();
}

async function dragMouse(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

test('builds a page: the + menu adds a heading to the canvas', async ({ page }) => {
  await gotoSeeded(page);
  await page.getByRole('button', { name: 'Add element or component' }).click();
  await page.getByRole('button', { name: 'Heading', exact: true }).first().click();
  await expect(page.locator('.viewport-canvas').first().getByText('A clear heading')).toBeVisible();
});

test('component menu inserts an instance onto the canvas', async ({ page }) => {
  const defRoot = {
    ...createNode('stack', { name: 'HeroCard' }),
    children: [{ ...createNode('heading'), props: { ...createNode('heading').props, text: 'Component hero' } }],
  };
  const def = createComponentDef({ name: 'HeroCard', root: defRoot });
  const home = createPage({ name: 'Home', slug: '', title: 'Home' });
  const pageFile = { ...home, root: createNode('page') };
  const project = { ...createProject({ name: 'E2E', pages: [{ id: home.id, slug: '' }] }), components: [def] };
  await page.addInitScript((seed) => {
    localStorage.setItem('website-builder:project-v2', JSON.stringify(seed));
  }, { project, pages: { [home.id]: pageFile } });
  await page.goto('/');
  await expect(page.getByText('Website Builder', { exact: true })).toBeVisible();

  const canvas = page.locator('.viewport-canvas').first();
  await page.getByRole('button', { name: 'Add element or component' }).click();
  await page.getByRole('button', { name: /HeroCard/ }).click();
  await expect(canvas.getByText('Component hero')).toBeVisible();
});

test('breakpoint override edits only that breakpoint', async ({ page }) => {
  const heading = createNode('heading');
  await gotoSeeded(page, [heading]);
  await page.locator('.viewport-canvas').first().getByText('A clear heading').click();
  await page.getByLabel('Editing breakpoint').selectOption({ label: 'Tablet (768px)' });
  const fontSize = page.getByLabel('Font Size', { exact: true });
  await fontSize.fill('56');
  await page.getByLabel('Editing breakpoint').selectOption({ value: '' });
  await expect(page.getByLabel('Font Size', { exact: true })).toHaveValue('40');
  await page.getByLabel('Editing breakpoint').selectOption({ label: 'Tablet (768px)' });
  await expect(page.getByLabel('Font Size', { exact: true })).toHaveValue('56');
});

test('hierarchy drag reparents a row into another node', async ({ page }) => {
  const alpha = { ...createNode('stack', { name: 'Alpha' }), children: [] };
  const beta = { ...createNode('stack', { name: 'Beta' }), children: [] };
  await gotoSeeded(page, [alpha, beta]);
  const betaRow = page.locator(`[data-tree-id="${beta.id}"] .tree-row`);
  const alphaRow = page.locator(`[data-tree-id="${alpha.id}"] .tree-row`);
  await betaRow.scrollIntoViewIfNeeded();
  const from = (await betaRow.boundingBox())!;
  const to = (await alphaRow.boundingBox())!;
  // Grab the row label (left side); the center is covered by hover row actions.
  await dragMouse(
    page,
    { x: from.x + 48, y: from.y + from.height / 2 },
    { x: to.x + 48, y: to.y + to.height / 2 },
  );
  // Autosave mirrors the project to localStorage (debounced).
  await page.waitForTimeout(800);
  const stored = await page.evaluate(() => localStorage.getItem('website-builder:project-v2'));
  const parsed = JSON.parse(stored as string) as {
    pages: Record<string, { root: SceneNode }>;
  };
  const root = Object.values(parsed.pages)[0].root;
  const alphaAfter = root.children.find((child) => child.id === alpha.id);
  expect(alphaAfter?.children.some((child) => child.id === beta.id)).toBe(true);
});

test('hierarchy type-ahead and in-app page delete confirmation', async ({ page }) => {
  const alpha = { ...createNode('stack', { name: 'Alpha' }), children: [] };
  const beta = { ...createNode('stack', { name: 'Beta' }), children: [] };
  await gotoSeeded(page, [alpha, beta]);

  // Type-ahead: focus the tree and press the first letter of a row's label.
  await page.locator('[data-tree-id]').first().focus();
  await page.keyboard.press('b');
  await expect(page.locator(`[data-tree-id="${beta.id}"]`)).toBeFocused();

  // Create a second page through the naming dialog…
  await page.getByRole('button', { name: '+ Page' }).click();
  await page.getByLabel('Page name').fill('About');
  await page.getByRole('button', { name: 'Create page' }).click();
  const aboutRow = page.getByRole('button', { name: /^About/ });
  await expect(aboutRow).toBeVisible();

  // …then delete it through the in-place confirm, not window.confirm.
  await page.getByRole('button', { name: 'Delete page About' }).click();
  await expect(page.locator('.inline-confirm')).toContainText('Delete page “About”');
  await page.getByRole('button', { name: 'Delete page', exact: true }).click();
  await expect(aboutRow).toHaveCount(0);
});

test('export ZIP contains runtime.js only when actions exist', async ({ page }) => {
  const target = {
    ...createNode('paragraph'),
    props: { ...createNode('paragraph').props, display: 'none' },
  };
  const button = {
    ...createNode('button'),
    actions: [{ id: 'act-1', trigger: 'click' as const, kind: 'toggle' as const, targetId: target.id }],
  };
  await gotoSeeded(page, [button, target]);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export site' }).click(),
  ]);
  const path = await download.path();
  const bytes = await import('node:fs').then((fs) => fs.readFileSync(path as string));
  const files = unzipSync(bytes);
  expect(Object.keys(files)).toContain('runtime.js');
  expect(Object.keys(files)).toContain('index.html');
  expect(Object.keys(files)).toContain('styles.css');
  const html = new TextDecoder().decode(files['index.html']);
  expect(html).toContain('runtime.js');
});

test('export without actions ships zero JS', async ({ page }) => {
  await gotoSeeded(page, [createNode('heading')]);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export site' }).click(),
  ]);
  const path = await download.path();
  const bytes = await import('node:fs').then((fs) => fs.readFileSync(path as string));
  const files = unzipSync(bytes);
  expect(Object.keys(files)).not.toContain('runtime.js');
  expect(new TextDecoder().decode(files['index.html'])).not.toContain('<script');
});

test('preview mode fires a toggle action on the canvas', async ({ page }) => {
  const target = {
    ...createNode('paragraph', { name: 'Secret' }),
    props: { ...createNode('paragraph').props, display: 'none' },
  };
  const button = {
    ...createNode('button'),
    actions: [{ id: 'act-1', trigger: 'click' as const, kind: 'toggle' as const, targetId: target.id }],
  };
  await gotoSeeded(page, [button, target]);
  // Edit mode by default: the target stays hidden and the button selects.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.viewport-canvas').first().getByRole('button', { name: 'Click me' }).click();
  const display = await page.evaluate((id) => {
    const el = document.querySelector(`.viewport-canvas [data-node-id="${id}"]`) as HTMLElement;
    return getComputedStyle(el).display;
  }, target.id);
  expect(display).toBe('block');
});

test('offline reload still renders the editor (PWA shell)', async ({ page, context }) => {
  await gotoSeeded(page, [createNode('heading')]);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Website Builder', { exact: true })).toBeVisible();
  await expect(page.locator('.viewport-canvas').first()).toBeVisible();
});

test('Alt+drag moves a node visually without touching the hierarchy', async ({ page }) => {
  const heading = createNode('heading');
  const paragraph = createNode('paragraph');
  await gotoSeeded(page, [heading, paragraph]);
  const canvas = page.locator('.viewport-canvas').first();
  const target = canvas.getByText('A clear heading');
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  await page.keyboard.down('Alt');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 24, { steps: 10 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await page.waitForTimeout(800);
  const stored = await page.evaluate(() => localStorage.getItem('website-builder:project-v2'));
  const parsed = JSON.parse(stored as string) as { pages: Record<string, { root: SceneNode }> };
  const root = Object.values(parsed.pages)[0].root;
  // Tree order unchanged (heading still first)…
  expect(root.children.map((child) => child.id)).toEqual([heading.id, paragraph.id]);
  // …but the heading gained a visual translate offset from the modifier drag.
  const moved = root.children.find((child) => child.id === heading.id);
  expect(moved?.props['translate-x']).toBe('40px');
  expect(moved?.props['translate-y']).toBe('24px');
});

// --- M7/M8 publish-path golden flows (M7.12) --------------------------------

type SeedPage = ReturnType<typeof createPage>;

async function gotoProject(page: Page, pages: SeedPage[]) {
  const project = createProject({ name: 'E2E', pages: pages.map((p) => ({ id: p.id, slug: p.slug })) });
  const seed = { project, pages: Object.fromEntries(pages.map((p) => [p.id, p])) };
  await page.addInitScript((data) => {
    localStorage.setItem('website-builder:project-v2', JSON.stringify(data));
  }, seed);
  await page.goto('/');
  await expect(page.getByText('Website Builder', { exact: true })).toBeVisible();
}

async function exportSiteZip(page: Page): Promise<Record<string, string>> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export site' }).click(),
  ]);
  const path = await download.path();
  const bytes = await import('node:fs').then((fs) => fs.readFileSync(path as string));
  return Object.fromEntries(
    Object.entries(unzipSync(bytes)).map(([name, data]) => [name, new TextDecoder().decode(data)]),
  );
}

test('typed link destination survives a slug rename end-to-end', async ({ page }) => {
  const home = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home' });
  const about = createPage({ id: 'about', name: 'About', slug: 'about', title: 'About' });
  const link = { ...createNode('link'), id: 'link1' };
  home.root.children = [link];
  about.root.children = [createNode('heading')];
  await gotoProject(page, [home, about]);

  await page.locator('.viewport-canvas').first().getByText('Learn more').click();
  await page.getByLabel('Link Page').selectOption('about');

  // Rename the About slug; the stored page id keeps the link correct.
  await page.locator('.page-row').filter({ hasText: 'About' }).first().click();
  await page.getByRole('button', { name: 'Page and project settings' }).click();
  const slug = page.getByLabel('Slug (URL path)');
  await slug.fill('company');
  await slug.press('Tab');
  await page.getByRole('button', { name: 'Close settings' }).click();

  const files = await exportSiteZip(page);
  expect(files['index.html']).toContain('href="company/index.html"');
  expect(files['company/index.html']).toBeTruthy();
});

test('chrome preset created from selection composes onto every exported page', async ({ page }) => {
  const home = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home' });
  const about = createPage({ id: 'about', name: 'About', slug: 'about', title: 'About' });
  const header = {
    ...createNode('heading'),
    props: { ...createNode('heading').props, text: 'Site header' },
  };
  home.root.children = [header];
  about.root.children = [createNode('heading')];
  await gotoProject(page, [home, about]);

  await page.locator('.viewport-canvas').first().getByText('Site header').click();
  await page.getByRole('button', { name: 'Page and project settings' }).click();
  await page.getByRole('button', { name: 'Create header from selection' }).click();
  await page.getByRole('button', { name: 'Close settings' }).click();

  const files = await exportSiteZip(page);
  expect(files['index.html']).toContain('Site header');
  expect(files['about/index.html']).toContain('Site header');
});

test('print design creates a sheet and exports standalone HTML', async ({ page }) => {
  await gotoSeeded(page);
  await page.getByRole('button', { name: '+ Print' }).click();
  await page.getByRole('button', { name: 'Create design' }).click();
  await expect(page.getByText(/A4 portrait · 210×297mm/)).toBeVisible();
  await expect(page.locator('.viewport-canvas.is-print.is-edit')).toBeTruthy();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export print HTML' }).first().click(),
  ]);
  const path = await download.path();
  const html = await import('node:fs').then((fs) => fs.readFileSync(path as string, 'utf8'));
  expect(html).toContain('@page');
  expect(html).toContain('size: 210mm 297mm');
});

test('animation tab creates a clip, adds a track and scrubs', async ({ page }) => {
  const heading = createNode('heading');
  await gotoSeeded(page, [heading]);
  await page.locator('.viewport-canvas').first().getByText('A clear heading').click();
  await page.getByRole('tab', { name: /Animation/ }).click();
  await page.getByRole('button', { name: '+ New clip' }).click();
  await expect(page.getByText('Clip 1')).toBeVisible();
  await page.getByRole('button', { name: '+ Track' }).click();
  await expect(page.getByText('font-size').first()).toBeVisible();
  await page.getByLabel('Scrub timeline').fill('0.5');
  await expect(page.getByText('0.50s / 2.00s')).toBeVisible();
});

test('form provider preset exports Netlify markup', async ({ page }) => {
  const input = {
    ...createNode('input'),
    props: { ...createNode('input').props, id: 'email', name: 'email', type: 'email' },
  };
  const form = { ...createNode('form'), id: 'f1', children: [input] };
  await gotoSeeded(page, [form]);
  await page.locator('[data-tree-id="f1"] .tree-row').first().click();
  await page.getByLabel('Provider').selectOption('netlify');
  const files = await exportSiteZip(page);
  expect(files['index.html']).toContain('data-netlify="true"');
  expect(files['index.html']).toContain('name="form-f1"');
  expect(files['index.html']).toContain('name="form-name"');
});

test('collection template generates one exported page per item (M10)', async ({ page }) => {
  const home = createPage({ id: 'home', name: 'Home', slug: '', title: 'Home' });
  home.root.children = [{ ...createNode('heading'), props: { ...createNode('heading').props, text: 'Welcome' } }];
  const template = createPage({ id: 'tpl', name: 'Post template', slug: 'blog', title: '{{title}}', collectionId: 'posts' });
  const heading = {
    ...createNode('heading'),
    props: { ...createNode('heading').props, text: 'Placeholder', 'bind-field': 'title' },
  };
  template.root.children = [heading];
  const project = createProject({ name: 'Blog', pages: [{ id: 'home', slug: '' }, { id: 'tpl', slug: 'blog' }] });
  project.collections = [
    {
      id: 'posts',
      name: 'Blog posts',
      fields: [{ id: 'title', label: 'Title', type: 'text', required: true }],
      items: [
        { id: 'i1', slug: 'hello-world', fields: { title: 'Hello World' } },
        { id: 'i2', slug: 'second', fields: { title: 'Second Post' } },
      ],
    },
  ];
  const seed = { project, pages: { home, tpl: template } };
  await page.addInitScript((data) => {
    localStorage.setItem('website-builder:project-v2', JSON.stringify(data));
  }, seed);
  await page.goto('/');
  await expect(page.getByText('Website Builder', { exact: true })).toBeVisible();

  const files = await exportSiteZip(page);
  expect(files['blog/hello-world/index.html']).toContain('Hello World');
  expect(files['blog/second/index.html']).toContain('Second Post');
  expect(files['blog/hello-world/index.html']).not.toContain('Placeholder');
  expect(files['blog/index.html']).toBeUndefined();
});
