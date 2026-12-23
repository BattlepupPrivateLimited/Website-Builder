import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { ACTIVISION_CONTENT, ACTIVISION_MEDIA, activisionAssetFiles } from './activision-fixture';

/**
 * End-to-end UX flow: recreate the activision.com homepage by driving the
 * editor like a user - create pages, insert elements from the palette, style
 * them through the inspector, set responsive breakpoint overrides, then edit,
 * undo and export. The only seeded inputs are the licensed media bytes
 * (imported through the Assets panel) and the project the app starts with.
 *
 * Structural reference: https://www.activision.com/ (studied via the Wayback
 * Machine capture of 2026-12-16 because the live site timed out). Nav is
 * Games / About / Careers / Support plus Login / Sign Up; the home page is a
 * game hero carousel, Latest News & Articles, a Support band, a Careers
 * banner and a multi-column footer.
 */

test.describe.configure({ timeout: 480_000 });
test.use({ actionTimeout: 20_000 });

const ARTIFACT_DIR = process.env.ACTIVISION_ARTIFACT_DIR;

const decoder = new TextDecoder();

const canvasOf = (page: Page) =>
  page.locator('.breakpoint-frame[aria-label="Desktop, 1280px"] .viewport-canvas');
const inspectorOf = (page: Page) => page.locator('.inspector');

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Case-sensitive exact text match inside a scope (getByText is case-insensitive). */
function exactText(scope: Locator, text: string): Locator {
  return scope.getByText(new RegExp(`^${escapeRegExp(text)}$`));
}

/** The hierarchy row whose label is exactly `name`. */
function treeRow(page: Page, name: string): Locator {
  return page.locator('.tree-row').filter({
    has: page.locator('.tree-label').filter({ hasText: new RegExp(`^${escapeRegExp(name)}$`) }),
  });
}

/** Select a node in the hierarchy and wait for the inspector to show it. */
async function selectNode(page: Page, name: string): Promise<void> {
  const row = treeRow(page, name);
  await expect(row, `hierarchy row "${name}"`).toHaveCount(1);
  // Click inside the row's own left indent padding. The row's center can land
  // on the leading collapse toggle (which stops propagation, so nothing gets
  // selected), and the name label is squeezed to zero width on deep rows.
  await row.click({ position: { x: 2, y: 2 } });
  await expect(page.getByLabel('Node name')).toHaveValue(name);
}

type PropKind = 'text' | 'color' | 'enum' | 'number';
type PropEntry = [label: string, value: string, kind?: PropKind];

/** Enum option labels used by the fixture mapped to their stable option values. */
const ENUM_VALUES: Record<string, string> = {
  Row: 'row',
  Column: 'column',
  'Space Between': 'space-between',
  Center: 'center',
  'Flex Start': 'flex-start',
  Stretch: 'stretch',
  Flex: 'flex',
  Grid: 'grid',
  'Extra Bold': '800',
  Bold: '700',
  Semibold: '600',
  Medium: '500',
  Contain: 'contain',
  Cover: 'cover',
  None: 'none',
  Solid: 'solid',
  Left: 'left',
};

async function setColor(field: Locator, value: string): Promise<void> {
  try {
    await field.fill(value);
  } catch {
    // Native colour swatches expose a picker, not a text field. Playwright's
    // fill() rejects some Chromium builds for input[type=color]; setting the
    // value and firing the same input/change events the picker emits is the
    // smallest fallback and still goes through React's onChange.
    await field.evaluate((element, next) => {
      const input = element as HTMLInputElement;
      // Native setter keeps React's value tracker stale, so the dispatched
      // input event reaches onChange exactly like a real picker change.
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, next);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
  }
}

/** Inspector control for a property, tolerating the ", Inherited from …" badge in its name. */
function inspectorField(page: Page, label: string): Locator {
  return inspectorOf(page).getByLabel(new RegExp(`^${escapeRegExp(label)}(,|$)`));
}

/** Set one inspector property on the selected node at the active scope. */
async function setProp(page: Page, label: string, value: string, kind: PropKind = 'text'): Promise<void> {
  const field = inspectorField(page, label);
  await field.scrollIntoViewIfNeeded();
  if (kind === 'enum') {
    const mapped = ENUM_VALUES[value];
    await field.selectOption(mapped ?? { label: value });
    return;
  }
  if (kind === 'color') {
    await setColor(field, value);
    return;
  }
  // CSS length fields disable the amount input while the value is a keyword
  // ("auto"): pick the unit first (the same select a user would use), then type.
  if ((await field.isDisabled()) && String(value).trim() !== '') {
    const unitSelect = inspectorOf(page).getByLabel(`${label} unit`, { exact: true });
    if ((await unitSelect.count()) > 0 && (await unitSelect.isEnabled())) {
      const unit = String(value).trim().replace(/^-?\d*\.?\d*/, '') || 'px';
      if ((await unitSelect.locator(`option[value="${unit}"]`).count()) === 0) {
        await unitSelect.selectOption('px');
      } else {
        await unitSelect.selectOption(unit);
      }
      await expect(field).toBeEnabled();
    }
  }
  await field.fill(value);
  await field.blur();
}

async function setProps(page: Page, entries: PropEntry[]): Promise<void> {
  for (const [label, value, kind] of entries) await setProp(page, label, value, kind);
}

async function setBreakpoint(page: Page, label: 'Base' | 'Mobile (375px)' | 'Tablet (768px)'): Promise<void> {
  await page
    .getByLabel('Editing breakpoint')
    .selectOption(label === 'Base' ? { value: '' } : { label });
}

/** Insert an element from the palette under `parent`, then name and select it. */
async function addNode(page: Page, parent: string, paletteLabel: string, name: string): Promise<void> {
  await selectNode(page, parent);
  await page.getByRole('button', { name: 'Add element or component' }).click();
  const popover = page.locator('.hierarchy-popover');
  await expect(popover).toBeVisible();
  await popover.getByLabel('Search elements').fill(paletteLabel);
  const item = popover.getByRole('button', { name: paletteLabel, exact: true }).first();
  await expect(item, `palette item "${paletteLabel}"`).toBeVisible();
  await item.click();
  await expect(popover).toHaveCount(0);
  const nameField = page.getByLabel('Node name');
  await expect(nameField).not.toHaveValue('');
  await nameField.fill(name);
  await nameField.blur();
  await setBreakpoint(page, 'Base');
}

/** Add a node and apply its base styles in one step. */
async function addStyled(
  page: Page,
  parent: string,
  paletteLabel: string,
  name: string,
  props: PropEntry[] = [],
): Promise<void> {
  await addNode(page, parent, paletteLabel, name);
  if (props.length > 0) await setProps(page, props);
}

async function createPage(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: '+ Page' }).click();
  await page.getByLabel('Page name').fill(name);
  await page.getByRole('button', { name: 'Create page' }).click();
  await expect(page.locator('.page-row').filter({ hasText: name }).first()).toBeVisible();
}

async function openPage(page: Page, name: string): Promise<void> {
  await page.locator('.page-row').filter({ hasText: name }).first().click();
  await expect(page.locator('.page-row').filter({ hasText: name }).first()).toHaveAttribute('aria-current', 'page');
}

/** Set a value at Mobile and restore the base value at Tablet (mobile-first cascade). */
async function setResponsive(
  page: Page,
  node: string,
  mobile: PropEntry[],
  tablet: PropEntry[],
): Promise<void> {
  await selectNode(page, node);
  await setBreakpoint(page, 'Mobile (375px)');
  await setProps(page, mobile);
  await setBreakpoint(page, 'Tablet (768px)');
  await setProps(page, tablet);
  await setBreakpoint(page, 'Base');
}

test('activision.com homepage recreation: author in the UI, edit, undo and export', async ({ page }, testInfo) => {
  const artifact = (name: string) => {
    if (!ARTIFACT_DIR) return testInfo.outputPath(name);
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    return join(ARTIFACT_DIR, name);
  };

  // The app starts with a fresh Untitled site project containing Home.
  await page.goto('/');
  await expect(page.getByText('Website Builder', { exact: true })).toBeVisible();

  await test.step('create the Games and About pages', async () => {
    await expect(page.locator('.page-row')).toHaveCount(1);
    await createPage(page, 'Games');
    await createPage(page, 'About');
    await expect(page.locator('.page-row')).toHaveCount(3);
    await openPage(page, 'Home');
  });

  await test.step('import the licensed Activision media through the Assets panel', async () => {
    await page.getByRole('tab', { name: /Assets/ }).click();
    await page
      .locator('input[aria-label="Import asset files"]')
      .setInputFiles(activisionAssetFiles());
    for (const media of ACTIVISION_MEDIA) {
      await expect(page.locator('.asset-row-name').filter({ hasText: media.file })).toHaveCount(1);
    }
    await page.getByRole('button', { name: 'Close bottom panel' }).click();
  });

  await test.step('set the black-page theme on Body', async () => {
    await selectNode(page, 'Body');
    await setProps(page, [
      ['Background', '#000000', 'color'],
      ['Text Color', '#ffffff', 'color'],
      ['Padding', '0px'],
      ['Gap', '0px'],
    ]);
  });

  await test.step('build the header: logo, primary nav and utility links', async () => {
    await addStyled(page, 'Body', 'Header', 'Site header', [
      ['Background', '#000000', 'color'],
      ['Padding', '18px 32px'],
      ['Direction', 'Row', 'enum'],
      ['Justify', 'Space Between', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Gap', '24px'],
      ['Border Width', '0px 0px 1px 0px'],
      ['Border Color', '#333333', 'color'],
    ]);

    await addStyled(page, 'Site header', 'Stack', 'Header logo', [
      ['Direction', 'Row', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Gap', '12px'],
      ['Padding', '0px'],
    ]);
    await addStyled(page, 'Header logo', 'Image', 'Logo mark', [
      ['Image URL', 'assets/activision-logo.svg'],
      ['Description', 'Activision logo'],
      ['Width', '40px'],
      ['Height', '40px'],
      ['Fit', 'Contain', 'enum'],
      ['Corner Radius', '0px'],
    ]);
    await addStyled(page, 'Header logo', 'Heading', 'Site name', [
      ['Text', 'ACTIVISION'],
      ['Font Size', '22px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);

    await addStyled(page, 'Site header', 'Navigation', 'Primary nav', [
      ['Direction', 'Row', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Gap', '16px'],
      ['Padding', '0px'],
    ]);
    const navLinks: [string, string, string | null][] = [
      ['Games link', 'Games', 'Games (games)'],
      ['About link', 'About', 'About (about)'],
      ['Careers link', 'Careers', null],
      ['Support link', 'Support', null],
    ];
    for (const [name, label, pageOption] of navLinks) {
      await addStyled(page, 'Primary nav', 'Link', name, [
        ['Label', label],
        ...(pageOption
          ? ([['Link Page', pageOption, 'enum']] as PropEntry[])
          : ([['Destination', '#']] as PropEntry[])),
        ['Text Color', '#ffffff', 'color'],
        ['Font Size', '14px'],
        ['Weight', 'Semibold', 'enum'],
        ['Decoration', 'None', 'enum'],
      ]);
    }

    await addStyled(page, 'Site header', 'Stack', 'Utility links', [
      ['Direction', 'Row', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Gap', '16px'],
      ['Padding', '0px'],
    ]);
    for (const [name, label] of [
      ['Login link', 'Login'],
      ['Sign up link', 'Sign Up'],
    ]) {
      await addStyled(page, 'Utility links', 'Link', name, [
        ['Label', label],
        ['Destination', '#'],
        ['Text Color', '#b3b6b7', 'color'],
        ['Font Size', '14px'],
        ['Decoration', 'None', 'enum'],
      ]);
    }
  });

  await test.step('build the hero band for the featured game', async () => {
    await addStyled(page, 'Body', 'Main', 'Page main', [
      ['Padding', '0px'],
      ['Gap', '0px'],
    ]);
    await addStyled(page, 'Page main', 'Section', 'Hero band', [
      ['Background', '#000000', 'color'],
      ['Padding', '96px 48px'],
      ['Gap', '24px'],
      ['Align', 'Flex Start', 'enum'],
    ]);
    await addStyled(page, 'Hero band', 'Paragraph', 'Hero kicker', [
      ['Text', ACTIVISION_CONTENT.heroKicker],
      ['Font Size', '13px'],
      ['Weight', 'Bold', 'enum'],
      ['Text Color', '#0768af', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Hero band', 'Heading', 'Hero heading', [
      ['Text', ACTIVISION_CONTENT.heroHeading],
      ['Font Size', ACTIVISION_CONTENT.heroFontSize],
      ['Weight', 'Extra Bold', 'enum'],
      ['Line Height', '1.05em'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Hero band', 'Paragraph', 'Hero tagline', [
      ['Text', ACTIVISION_CONTENT.heroTagline],
      ['Font Size', '20px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Hero band', 'Stack', 'Hero actions', [
      ['Direction', 'Row', 'enum'],
      ['Gap', '16px'],
      ['Padding', '0px'],
    ]);
    await addStyled(page, 'Hero actions', 'Button', 'Get now button', [
      ['Label', 'Get Now'],
      ['Background', '#0768af', 'color'],
      ['Text Color', '#ffffff', 'color'],
      ['Padding', '14px 24px'],
      ['Corner Radius', '4px'],
      ['Weight', 'Semibold', 'enum'],
    ]);
    await addStyled(page, 'Hero actions', 'Button', 'Visit site button', [
      ['Label', 'Visit Site'],
      ['Text Color', '#ffffff', 'color'],
      ['Border Width', '1px'],
      ['Border Color', '#ffffff', 'color'],
      ['Border Style', 'Solid', 'enum'],
      ['Padding', '14px 24px'],
      ['Corner Radius', '4px'],
      ['Weight', 'Semibold', 'enum'],
    ]);
  });

  await test.step('build the featured games grid as typographic cards', async () => {
    await addStyled(page, 'Page main', 'Section', 'Featured games', [
      ['Background', '#000000', 'color'],
      ['Padding', '64px 48px'],
      ['Gap', '24px'],
    ]);
    await addStyled(page, 'Featured games', 'Heading', 'Featured heading', [
      ['Text', ACTIVISION_CONTENT.sectionHeadings[0]],
      ['Font Size', '36px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Featured games', 'Grid', 'Games grid', [
      ['Columns', '3', 'number'],
      ['Gap', '24px'],
      ['Padding', '0px'],
    ]);
    for (const [index, game] of ACTIVISION_CONTENT.games.entries()) {
      const card = `Game card ${index + 1}`;
      await addStyled(page, 'Games grid', 'Article', card, [
        ['Background', '#111111', 'color'],
        ['Padding', '20px'],
        ['Gap', '8px'],
        ['Corner Radius', '8px'],
        ['Border Width', '1px'],
        ['Border Color', '#222222', 'color'],
      ]);
      await addStyled(page, card, 'Heading', `${card} title`, [
        ['Text', game.title],
        ['Font Size', '20px'],
        ['Weight', 'Bold', 'enum'],
        ['Text Color', '#ffffff', 'color'],
        ['Margin', '0px'],
      ]);
      await addStyled(page, card, 'Paragraph', `${card} genre`, [
        ['Text', game.genre],
        ['Font Size', '13px'],
        ['Text Color', '#b3b6b7', 'color'],
        ['Margin', '0px'],
      ]);
    }
    await addStyled(page, 'Featured games', 'Link', 'All games link', [
      ['Label', 'View All Games'],
      ['Destination', 'https://www.activision.com/games'],
      ['Text Color', '#0768af', 'color'],
      ['Font Size', '15px'],
      ['Decoration', 'None', 'enum'],
    ]);
  });

  await test.step('build the Latest News & Articles list', async () => {
    await addStyled(page, 'Page main', 'Section', 'Latest news', [
      ['Background', '#000000', 'color'],
      ['Padding', '64px 48px'],
      ['Gap', '20px'],
    ]);
    await addStyled(page, 'Latest news', 'Heading', 'News heading', [
      ['Text', ACTIVISION_CONTENT.sectionHeadings[1]],
      ['Font Size', '36px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Latest news', 'Link', 'All news link', [
      ['Label', 'All News'],
      ['Destination', 'https://blog.activision.com/'],
      ['Text Color', '#0768af', 'color'],
      ['Font Size', '15px'],
      ['Decoration', 'None', 'enum'],
    ]);
    await addStyled(page, 'Latest news', 'Stack', 'News list', [['Gap', '20px'], ['Padding', '0px']]);
    for (const [index, item] of ACTIVISION_CONTENT.news.entries()) {
      if (index > 0) {
        await addStyled(page, 'News list', 'Divider', `News divider ${index}`, [
          ['Background', '#333333', 'color'],
          ['Height', '1px'],
          ['Margin', '0px'],
        ]);
      }
      const row = `News item ${index + 1}`;
      await addStyled(page, 'News list', 'Stack', row, [['Gap', '6px'], ['Padding', '0px']]);
      await addStyled(page, row, 'Paragraph', `${row} date`, [
        ['Text', item.date],
        ['Font Size', '12px'],
        ['Text Color', '#b3b6b7', 'color'],
        ['Margin', '0px'],
      ]);
      await addStyled(page, row, 'Heading', `${row} title`, [
        ['Text', item.title],
        ['Font Size', '22px'],
        ['Weight', 'Bold', 'enum'],
        ['Text Color', '#ffffff', 'color'],
        ['Margin', '0px'],
      ]);
      await addStyled(page, row, 'Link', `${row} read more`, [
        ['Label', 'Read More'],
        ['Destination', 'https://blog.activision.com/'],
        ['Text Color', '#0768af', 'color'],
        ['Font Size', '14px'],
        ['Decoration', 'None', 'enum'],
      ]);
    }
  });

  await test.step('build the Support and Careers bands', async () => {
    await addStyled(page, 'Page main', 'Section', 'Support band', [
      ['Background', '#0d0d0d', 'color'],
      ['Padding', '56px 48px'],
      ['Gap', '12px'],
    ]);
    await addStyled(page, 'Support band', 'Heading', 'Support heading', [
      ['Text', ACTIVISION_CONTENT.sectionHeadings[2]],
      ['Font Size', '32px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Support band', 'Paragraph', 'Support text', [
      ['Text', 'Answers, server status and a support team one click away.'],
      ['Font Size', '16px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Support band', 'Button', 'Support button', [
      ['Label', 'Visit Support'],
      ['Background', '#0768af', 'color'],
      ['Text Color', '#ffffff', 'color'],
      ['Padding', '12px 20px'],
      ['Corner Radius', '4px'],
    ]);

    await addStyled(page, 'Page main', 'Section', 'Careers band', [
      ['Background', '#000000', 'color'],
      ['Padding', '64px 48px'],
      ['Gap', '12px'],
    ]);
    await addStyled(page, 'Careers band', 'Heading', 'Careers heading', [
      ['Text', ACTIVISION_CONTENT.sectionHeadings[3]],
      ['Font Size', '36px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Careers band', 'Paragraph', 'Careers text', [
      ['Text', 'Join the teams that design, build and ship the games.'],
      ['Font Size', '16px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Careers band', 'Button', 'Join us button', [
      ['Label', 'Join Us'],
      ['Background', '#0768af', 'color'],
      ['Text Color', '#ffffff', 'color'],
      ['Padding', '12px 20px'],
      ['Corner Radius', '4px'],
    ]);
    await addStyled(page, 'Careers band', 'Paragraph', 'Teams line', [
      ['Text', 'Our teams: Game Design · Art & Animation · Production · Engineering · QA'],
      ['Font Size', '14px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
  });

  await test.step('build the multi-column footer', async () => {
    await addStyled(page, 'Body', 'Footer', 'Site footer', [
      ['Background', '#000000', 'color'],
      ['Padding', '48px 32px'],
      ['Border Width', '1px 0px 0px 0px'],
      ['Border Color', '#333333', 'color'],
      ['Gap', '24px'],
    ]);
    await addStyled(page, 'Site footer', 'Grid', 'Footer columns', [
      ['Columns', '3', 'number'],
      ['Gap', '32px'],
      ['Padding', '0px'],
    ]);
    const columns: { name: string; heading: string; links: string[] }[] = [
      { name: 'Popular column', heading: 'POPULAR GAMES', links: ['Call of Duty', 'Tony Hawk', 'Crash Bandicoot', 'Spyro', ACTIVISION_CONTENT.footerLink] },
      { name: 'Company column', heading: 'COMPANY', links: ['Press', 'Research', 'Support'] },
      { name: 'Legal column', heading: 'LEGAL', links: ['Terms of Use', 'Privacy Policy', 'Online Safety'] },
    ];
    for (const column of columns) {
      await addStyled(page, 'Footer columns', 'Stack', column.name, [['Gap', '8px'], ['Padding', '0px']]);
      await addStyled(page, column.name, 'Heading', `${column.name} heading`, [
        ['Text', column.heading],
        ['Font Size', '14px'],
        ['Weight', 'Bold', 'enum'],
        ['Text Color', '#ffffff', 'color'],
        ['Margin', '0px'],
      ]);
      for (const link of column.links) {
        await addStyled(page, column.name, 'Link', `${column.name} ${link}`, [
          ['Label', link],
          ['Destination', '#'],
          ['Text Color', '#b3b6b7', 'color'],
          ['Font Size', '14px'],
          ['Decoration', 'None', 'enum'],
        ]);
      }
    }
    await addStyled(page, 'Site footer', 'Stack', 'Social row', [
      ['Direction', 'Row', 'enum'],
      ['Gap', '16px'],
      ['Padding', '0px'],
    ]);
    await addStyled(page, 'Social row', 'Paragraph', 'Follow heading', [
      ['Text', 'FOLLOW US'],
      ['Font Size', '12px'],
      ['Weight', 'Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    for (const network of ['Facebook', 'Twitter', 'YouTube']) {
      await addStyled(page, 'Social row', 'Link', `Social ${network}`, [
        ['Label', network],
        ['Destination', '#'],
        ['Text Color', '#b3b6b7', 'color'],
        ['Font Size', '12px'],
        ['Decoration', 'None', 'enum'],
      ]);
    }
    await addStyled(page, 'Site footer', 'Paragraph', 'Copyright', [
      ['Text', '© 2026 Activision Publishing, Inc. Fan-made recreation for the Website Builder demo.'],
      ['Font Size', '12px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Site footer', 'Paragraph', 'Region line', [
      ['Text', 'United States · English'],
      ['Font Size', '12px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
  });

  await test.step('add Mobile breakpoint overrides and restore them at Tablet', async () => {
    await setResponsive(
      page,
      'Site header',
      [
        ['Direction', 'Column', 'enum'],
        ['Gap', '12px'],
        ['Padding', '16px 20px'],
      ],
      [
        ['Direction', 'Row', 'enum'],
        ['Gap', '24px'],
        ['Padding', '18px 32px'],
      ],
    );
    await setResponsive(page, 'Primary nav', [['Gap', '8px']], [['Gap', '16px']]);
    await setResponsive(page, 'Hero band', [['Padding', '32px 20px']], [['Padding', '96px 48px']]);
    await setResponsive(
      page,
      'Hero heading',
      [['Font Size', '40px']],
      [['Font Size', ACTIVISION_CONTENT.heroFontSize]],
    );
    await setResponsive(page, 'Games grid', [['Columns', '1', 'number']], [['Columns', '3', 'number']]);
    await setResponsive(page, 'Footer columns', [['Columns', '1', 'number']], [['Columns', '3', 'number']]);
    await setResponsive(page, 'Site footer', [['Padding', '32px 20px']], [['Padding', '48px 32px']]);
  });

  await test.step('promote the header and footer to site chrome', async () => {
    await selectNode(page, 'Site header');
    await page.getByRole('button', { name: 'Page and project settings' }).click();
    await page.getByRole('button', { name: 'Create header from selection' }).click();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await selectNode(page, 'Site header');
    await page.locator('.inspector').getByRole('button', { name: 'Delete node' }).click();

    await selectNode(page, 'Site footer');
    await page.getByRole('button', { name: 'Page and project settings' }).click();
    await page.getByRole('button', { name: 'Create footer from selection' }).click();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await selectNode(page, 'Site footer');
    await page.locator('.inspector').getByRole('button', { name: 'Delete node' }).click();

    // The composed chrome is now rendered above and below each page root.
    const canvas = canvasOf(page);
    await expect(exactText(canvas, 'ACTIVISION')).toBeVisible();
    await expect(exactText(canvas, ACTIVISION_CONTENT.footerLink)).toBeVisible();
  });

  await test.step('author the Games page', async () => {
    await openPage(page, 'Games');
    await addStyled(page, 'Body', 'Main', 'Games main', [['Padding', '0px'], ['Gap', '0px']]);
    await addStyled(page, 'Games main', 'Section', 'Games hero', [
      ['Background', '#000000', 'color'],
      ['Padding', '64px 48px'],
      ['Gap', '16px'],
    ]);
    await addStyled(page, 'Games hero', 'Heading', 'Games title', [
      ['Text', ACTIVISION_CONTENT.gamesHeading],
      ['Font Size', '64px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Games hero', 'Paragraph', 'Games intro', [
      ['Text', 'Every franchise, one library: action, platforming, skateboarding and mobile.'],
      ['Font Size', '18px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Games main', 'Section', 'Games list band', [
      ['Background', '#000000', 'color'],
      ['Padding', '0px 48px 64px'],
      ['Gap', '16px'],
    ]);
    await addStyled(page, 'Games list band', 'Grid', 'Games list', [
      ['Columns', '3', 'number'],
      ['Gap', '16px'],
      ['Padding', '0px'],
    ]);
    for (const game of ACTIVISION_CONTENT.games.slice(0, 3)) {
      await addStyled(page, 'Games list', 'Link', `${game.title} link`, [
        ['Label', game.title],
        ['Destination', '#'],
        ['Text Color', '#ffffff', 'color'],
        ['Font Size', '20px'],
        ['Decoration', 'None', 'enum'],
      ]);
    }
    await addStyled(page, 'Games list band', 'Image', 'Games booth photo', [
      ['Image URL', 'assets/e3-booth.jpg'],
      ['Description', 'E3 2011 Activision booth'],
      ['Width', '100%'],
      ['Height', '260px'],
      ['Fit', 'Cover', 'enum'],
      ['Corner Radius', '8px'],
    ]);
    await addStyled(page, 'Games list band', 'Paragraph', 'Games photo caption', [
      ['Text', ACTIVISION_CONTENT.e3Caption],
      ['Font Size', '12px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
  });

  await test.step('author the About page', async () => {
    await openPage(page, 'About');
    await addStyled(page, 'Body', 'Main', 'About main', [['Padding', '0px'], ['Gap', '0px']]);
    await addStyled(page, 'About main', 'Section', 'About hero', [
      ['Background', '#000000', 'color'],
      ['Padding', '64px 48px'],
      ['Gap', '16px'],
    ]);
    await addStyled(page, 'About hero', 'Heading', 'About title', [
      ['Text', ACTIVISION_CONTENT.aboutHeading],
      ['Font Size', '64px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'About hero', 'Paragraph', 'About intro', [
      ['Text', 'A fan-made structural recreation of the activision.com homepage, built in the Website Builder editor.'],
      ['Font Size', '18px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'About main', 'Section', 'About story', [
      ['Background', '#0d0d0d', 'color'],
      ['Padding', '48px'],
      ['Gap', '16px'],
    ]);
    await addStyled(page, 'About story', 'Heading', 'Story heading', [
      ['Text', 'OUR STORY'],
      ['Font Size', '32px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'About story', 'Paragraph', 'Story text', [
      ['Text', 'From arcade cabinets to global studios: a publisher built around the people who make and play the games.'],
      ['Font Size', '16px'],
      ['Line Height', '1.7em'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'About story', 'Image', 'About HQ photo', [
      ['Image URL', 'assets/activision-headquarters.jpg'],
      ['Description', 'Activision headquarters building'],
      ['Width', '100%'],
      ['Height', '280px'],
      ['Fit', 'Cover', 'enum'],
      ['Corner Radius', '8px'],
    ]);
    await addStyled(page, 'About story', 'Paragraph', 'About photo caption', [
      ['Text', ACTIVISION_CONTENT.hqCaption],
      ['Font Size', '12px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
  });

  await test.step('desktop canvas contains the recreated structure in order', async () => {
    await openPage(page, 'Home');
    const canvas = canvasOf(page);
    for (const label of ACTIVISION_CONTENT.navLabels) {
      await expect(exactText(canvas, label).first()).toBeVisible();
    }
    await expect(exactText(canvas, ACTIVISION_CONTENT.heroHeading)).toBeVisible();
    for (const heading of ACTIVISION_CONTENT.sectionHeadings) {
      await expect(exactText(canvas, heading)).toBeVisible();
    }
    for (const game of ACTIVISION_CONTENT.games) {
      await expect(exactText(canvas, game.title)).toBeVisible();
    }
    const headings = await canvas.locator('h2').allTextContents();
    const expected = [...ACTIVISION_CONTENT.sectionHeadings];
    const positions = expected.map((heading) => headings.indexOf(heading));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);

    const desktopShot = artifact('activision-desktop.png');
    await page.screenshot({ path: desktopShot, fullPage: false });
    await testInfo.attach('activision-desktop', { path: desktopShot, contentType: 'image/png' });
    const canvasShot = artifact('activision-desktop-canvas.png');
    await canvas.screenshot({ path: canvasShot });
    await testInfo.attach('activision-desktop-canvas', { path: canvasShot, contentType: 'image/png' });
  });

  await test.step('Games and About pages switch and render their content', async () => {
    await openPage(page, 'Games');
    const canvas = canvasOf(page);
    await expect(exactText(canvas, ACTIVISION_CONTENT.gamesHeading)).toBeVisible();
    await expect(canvas.getByAltText('E3 2011 Activision booth')).toBeVisible();
    await expect(exactText(canvas, ACTIVISION_CONTENT.e3Caption)).toBeVisible();
    // Chrome follows the page.
    await expect(exactText(canvas, 'ACTIVISION')).toBeVisible();
    const gamesShot = artifact('activision-games.png');
    await canvas.screenshot({ path: gamesShot });
    await testInfo.attach('activision-games', { path: gamesShot, contentType: 'image/png' });

    await openPage(page, 'About');
    await expect(exactText(canvas, ACTIVISION_CONTENT.aboutHeading)).toBeVisible();
    await expect(canvas.getByAltText('Activision headquarters building')).toBeVisible();
    const aboutShot = artifact('activision-about.png');
    await canvas.screenshot({ path: aboutShot });
    await testInfo.attach('activision-about', { path: aboutShot, contentType: 'image/png' });

    await openPage(page, 'Home');
  });

  await test.step('Mobile breakpoint renders home and captures a screenshot', async () => {
    const mobileFrame = page.locator('.breakpoint-frame[aria-label="Mobile, 375px"]');
    const mobileCanvas = mobileFrame.locator('.viewport-canvas');
    // Only the active frame is interactive; activate Mobile first like a user.
    await mobileFrame.locator('.breakpoint-frame-header').click();
    await expect(mobileFrame.locator('.breakpoint-frame-header')).toHaveAttribute('aria-current', 'true');

    // Measure before selecting a node: the editor's selection outline and
    // resize handles are canvas chrome, not page content, and they extend a
    // few pixels past a full-width selected element.
    const overflowPx = await mobileCanvas.evaluate((el) => {
      const content = el.querySelector('.frame-content');
      return content ? Math.max(0, content.scrollWidth - el.clientWidth) : 0;
    });
    expect(overflowPx, 'Mobile home page must not overflow horizontally').toBeLessThanOrEqual(1);

    await exactText(mobileCanvas, ACTIVISION_CONTENT.heroHeading).click();
    await setBreakpoint(page, 'Mobile (375px)');
    await expect(mobileFrame.locator('.breakpoint-frame-header')).toHaveAttribute('aria-current', 'true');

    await expect(exactText(mobileCanvas, ACTIVISION_CONTENT.heroHeading)).toBeVisible();
    await expect(mobileCanvas.getByAltText('Activision logo').first()).toBeVisible();

    const mobileShot = artifact('activision-mobile.png');
    await mobileCanvas.screenshot({ path: mobileShot });
    await testInfo.attach('activision-mobile', { path: mobileShot, contentType: 'image/png' });
  });

  await test.step('edit the hero heading through the inspector, undo, then redo', async () => {
    const canvas = canvasOf(page);
    await page.locator('.breakpoint-frame[aria-label="Desktop, 1280px"] .breakpoint-frame-header').click();
    await exactText(canvas, ACTIVISION_CONTENT.heroHeading).click();
    await setBreakpoint(page, 'Base');

    const textField = page.getByLabel('Text', { exact: true });
    await expect(textField).toHaveValue(ACTIVISION_CONTENT.heroHeading);
    await textField.fill(ACTIVISION_CONTENT.heroHeadingEdited);
    await expect(exactText(canvas, ACTIVISION_CONTENT.heroHeadingEdited)).toBeVisible();

    const sizeField = page.getByLabel('Font Size', { exact: true });
    await expect(sizeField).toHaveValue('64');
    await sizeField.fill('72');
    await sizeField.press('Enter');
    await expect(sizeField).toHaveValue('72');

    const mobileCanvas = page.locator('.breakpoint-frame[aria-label="Mobile, 375px"] .viewport-canvas');
    await expect(exactText(mobileCanvas, ACTIVISION_CONTENT.heroHeadingEdited)).toHaveCSS(
      'font-size',
      '40px',
    );

    // Move focus out of the inspector so Ctrl+Z reaches editor history.
    await selectNode(page, 'Hero heading');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Control+z');
    await expect(sizeField).toHaveValue('64');
    await expect(exactText(canvas, ACTIVISION_CONTENT.heroHeadingEdited)).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(textField).toHaveValue(ACTIVISION_CONTENT.heroHeading);
    await expect(exactText(canvas, ACTIVISION_CONTENT.heroHeading)).toBeVisible();

    // Re-apply the edit so the exported HTML carries the edited copy.
    await textField.fill(ACTIVISION_CONTENT.heroHeadingEdited);
    await expect(exactText(canvas, ACTIVISION_CONTENT.heroHeadingEdited)).toBeVisible();
  });

  await test.step('export the site and inspect the ZIP', async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export site' }).click(),
    ]);
    const path = await download.path();
    expect(path).toBeTruthy();
    const bytes = readFileSync(path as string);
    const files = unzipSync(bytes);

    for (const name of ['index.html', 'games/index.html', 'about/index.html', 'styles.css']) {
      expect.soft(files[name], `expected ${name} in the exported ZIP`).toBeTruthy();
    }
    const home = decoder.decode(files['index.html']);
    expect(home).toContain(ACTIVISION_CONTENT.heroHeadingEdited);
    for (const label of ACTIVISION_CONTENT.navLabels) expect.soft(home).toContain(label);
    expect.soft(home).toContain(ACTIVISION_CONTENT.footerLink);
    expect.soft(decoder.decode(files['games/index.html'])).toContain(ACTIVISION_CONTENT.gamesHeading);
    expect.soft(decoder.decode(files['about/index.html'])).toContain(ACTIVISION_CONTENT.aboutHeading);
    expect.soft(files['assets/activision-logo.svg'], 'logo asset should ship with the site').toBeTruthy();

    if (ARTIFACT_DIR) {
      mkdirSync(ARTIFACT_DIR, { recursive: true });
      writeFileSync(join(ARTIFACT_DIR, 'activision-site.zip'), bytes);
    }
  });
});


