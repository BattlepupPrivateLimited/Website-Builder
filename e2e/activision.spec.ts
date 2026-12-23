import { expect, test } from '@playwright/test';
import { unzipSync, zipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { ACTIVISION_CONTENT, ACTIVISION_IDS, activisionFileTree } from './activision-fixture';

/**
 * End-to-end UX flow: import a multi-page marketing project, browse its pages,
 * edit a heading through the inspector, undo/redo that edit, then export the
 * static site and inspect the ZIP. Runs against the production preview build.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function fixtureZip(): Uint8Array {
  const tree = activisionFileTree();
  const entries: Record<string, Uint8Array> = {};
  for (const [path, content] of Object.entries(tree)) {
    entries[path] = typeof content === 'string' ? encoder.encode(content) : content;
  }
  return zipSync(entries, { level: 6 });
}

test('Activision-style marketing site: import, browse, edit, undo and export', async ({ page }) => {
  // The import asks to discard the current (fresh) project.
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/');
  await expect(page.getByText('Website Builder', { exact: true })).toBeVisible();

  const canvas = page.locator('.viewport-canvas').first();

  await test.step('import the project ZIP', async () => {
    await page
      .locator('input[aria-label="Load project ZIP or legacy JSON"]')
      .setInputFiles({
        name: 'activision-demo.zip',
        mimeType: 'application/zip',
        buffer: Buffer.from(fixtureZip()),
      });
    await expect(page.locator('.page-row')).toHaveCount(3);
    await expect(page.locator('.page-row').filter({ hasText: 'Games' })).toBeVisible();
    await expect(page.locator('.page-row').filter({ hasText: 'About' })).toBeVisible();
  });

  await test.step('home page renders the hero heading and logo', async () => {
    await expect(canvas.getByText(ACTIVISION_CONTENT.heroHeading, { exact: true })).toBeVisible();
    await expect(canvas.getByAltText('Activision logo').first()).toBeVisible();
    await expect(canvas.getByText(ACTIVISION_CONTENT.featuredHeading, { exact: true })).toBeVisible();
  });

  await test.step('Games page shows its heading and photo cards', async () => {
    await page.locator('.page-row').filter({ hasText: 'Games' }).first().click();
    await expect(canvas.getByText(ACTIVISION_CONTENT.gamesHeading, { exact: true })).toBeVisible();
    await expect(canvas.getByAltText('E3 2011 Activision booth')).toBeVisible();
    await expect(canvas.getByText(ACTIVISION_CONTENT.e3Caption, { exact: true })).toBeVisible();
  });

  await test.step('About page shows its heading, story and HQ photo', async () => {
    await page.locator('.page-row').filter({ hasText: 'About' }).first().click();
    await expect(canvas.getByText(ACTIVISION_CONTENT.aboutHeading, { exact: true })).toBeVisible();
    await expect(canvas.getByAltText('Activision headquarters building')).toBeVisible();
    await expect(canvas.getByText(ACTIVISION_CONTENT.hqCaption, { exact: true })).toBeVisible();
  });

  await test.step('edit Text + Font Size, undo, then redo', async () => {
    await page.locator('.page-row').filter({ hasText: 'Home' }).first().click();
    await canvas.getByText(ACTIVISION_CONTENT.heroHeading, { exact: true }).click();
    // Edit the base breakpoint: overrides are CSS-only, so a text override on
    // a media-query breakpoint would never reach the exported HTML.
    await page.getByLabel('Editing breakpoint').selectOption({ value: '' });

    const textField = page.getByLabel('Text', { exact: true });
    await expect(textField).toHaveValue(ACTIVISION_CONTENT.heroHeading);
    await textField.fill(ACTIVISION_CONTENT.heroHeadingEdited);
    await expect(canvas.getByText(ACTIVISION_CONTENT.heroHeadingEdited, { exact: true })).toBeVisible();

    const sizeField = page.getByLabel('Font Size', { exact: true });
    await expect(sizeField).toHaveValue('64');
    await sizeField.fill('72');
    await sizeField.press('Enter');
    await expect(canvas.getByText(ACTIVISION_CONTENT.heroHeadingEdited, { exact: true })).toHaveCSS(
      'font-size',
      ACTIVISION_CONTENT.heroFontSizeEdited,
    );
    await expect(sizeField).toHaveValue('72');

    // Move focus out of the inspector: the editor deliberately ignores undo
    // while the user is typing in a field (otherwise the browser's native
    // input undo would be what Ctrl+Z hits).
    await page.locator(`[data-tree-id="${ACTIVISION_IDS.homeHeroHeading}"] .tree-row`).click();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Control+z');
    await expect(sizeField).toHaveValue('64');
    await expect(canvas.getByText(ACTIVISION_CONTENT.heroHeadingEdited, { exact: true })).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(textField).toHaveValue(ACTIVISION_CONTENT.heroHeading);
    await expect(canvas.getByText(ACTIVISION_CONTENT.heroHeading, { exact: true })).toBeVisible();

    // Re-apply the edit so the exported HTML carries the edited copy.
    await textField.fill(ACTIVISION_CONTENT.heroHeadingEdited);
    await expect(canvas.getByText(ACTIVISION_CONTENT.heroHeadingEdited, { exact: true })).toBeVisible();
  });

  await test.step('export the site and inspect the ZIP', async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export site' }).click(),
    ]);
    const path = await download.path();
    expect(path).toBeTruthy();
    const files = unzipSync(readFileSync(path as string));

    for (const name of ['index.html', 'games/index.html', 'about/index.html', 'styles.css']) {
      expect.soft(files[name], `expected ${name} in the exported ZIP`).toBeTruthy();
    }
    const home = decoder.decode(files['index.html']);
    expect(home).toContain(ACTIVISION_CONTENT.heroHeadingEdited);
    expect.soft(decoder.decode(files['games/index.html'])).toContain(ACTIVISION_CONTENT.gamesHeading);
    expect.soft(decoder.decode(files['about/index.html'])).toContain(ACTIVISION_CONTENT.aboutHeading);
    expect.soft(files['assets/activision-logo.svg'], 'logo asset should ship with the site').toBeTruthy();
  });
});
