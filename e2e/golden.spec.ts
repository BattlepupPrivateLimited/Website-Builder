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

test('builds a page: palette drag adds a heading to the canvas', async ({ page }) => {
  await gotoSeeded(page);
  const paletteItem = page.getByRole('button', { name: 'Heading' }).first();
  await paletteItem.scrollIntoViewIfNeeded();
  const from = (await paletteItem.boundingBox())!;
  const canvas = page.locator('.viewport-canvas').first();
  const to = (await canvas.boundingBox())!;
  // Drop on empty frame space (below any content): must land inside the
  // page root, not be rejected for missing a node target (post-M6 fix).
  const dropX = to.x + 80;
  const dropY = Math.min(to.y + to.height - 40, (page.viewportSize()?.height ?? 720) - 120);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(dropX, dropY, { steps: 12 });
  // The drag ghost tracks the cursor mid-drag (real-pointer feedback).
  await expect(page.locator('.drag-ghost')).toHaveText('Heading');
  await page.mouse.up();
  await expect(canvas.getByText('A clear heading')).toBeVisible();
});

test('component drag inserts an instance onto the canvas', async ({ page }) => {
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

  const insert = page.getByRole('button', { name: 'Insert' }).first();
  await insert.scrollIntoViewIfNeeded();
  const from = (await insert.boundingBox())!;
  const canvas = page.locator('.viewport-canvas').first();
  const to = (await canvas.boundingBox())!;
  await dragMouse(
    page,
    { x: from.x + from.width / 2, y: from.y + from.height / 2 },
    { x: to.x + 80, y: Math.min(to.y + to.height - 40, (page.viewportSize()?.height ?? 720) - 120) },
  );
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
  await page.getByRole('button', { name: 'Edit' }).click();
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
