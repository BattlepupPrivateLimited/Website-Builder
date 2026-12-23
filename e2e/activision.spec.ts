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

test.describe.configure({ timeout: 1_200_000 });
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
  'Flex End': 'flex-end',
  Stretch: 'stretch',
  Relative: 'relative',
  Hidden: 'hidden',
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
  // Some labels (Anchor) also name a surrounding group widget, so keep only
  // real form controls.
  return inspectorOf(page)
    .getByLabel(new RegExp(`^${escapeRegExp(label)}(,|$)`))
    .and(inspectorOf(page).locator('input, select, textarea'));
}

/** Set one inspector property on the selected node at the active scope. */
async function setProp(page: Page, label: string, value: string, kind: PropKind = 'text'): Promise<void> {
  let field = inspectorField(page, label);
  // Low-level knobs (max-width, flex-basis, per-side spacing, …) live in the
  // folded Advanced group; open it only when the field is not already shown.
  if ((await field.count()) === 0) {
    await openInspectorGroup(page, 'Advanced');
    field = inspectorField(page, label);
  }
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

/** Rename the selected node through the inspector's Node name field. */
async function renameNode(page: Page, from: string, to: string): Promise<void> {
  await selectNode(page, from);
  const field = page.getByLabel('Node name');
  await field.fill(to);
  await field.blur();
  await expect(treeRow(page, to), `renamed hierarchy row "${to}"`).toHaveCount(1);
}

/** Expand a folded inspector group (Advanced holds low-level CSS controls). */
async function openInspectorGroup(page: Page, title: string): Promise<void> {
  const toggle = inspectorOf(page).getByRole('button', { name: title, exact: true });
  if ((await toggle.count()) === 0) return;
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
}

/** Move the selected node up among its siblings from the inspector. */
async function moveNodeUp(page: Page, times = 1): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await page.getByRole('button', { name: 'Move node up' }).click();
  }
}

const DESKTOP_FRAME = '.breakpoint-frame[aria-label="Desktop, 1280px"]';

/** data-node-id of the node currently selected in the desktop canvas. */
async function selectedNodeId(page: Page): Promise<string> {
  const id = await page
    .locator(`${DESKTOP_FRAME} .viewport-canvas .is-selected`)
    .first()
    .getAttribute('data-node-id');
  expect(id, 'selected node should render a data-node-id').toBeTruthy();
  return id as string;
}

/**
 * Read the carousel's current position from its inline translateX: the slide
 * index and that slide's heading. Inline transform is set synchronously by the
 * carousel action, so this never races the 300ms CSS transition.
 */
async function carouselPosition(page: Page, trackId: string): Promise<{ index: number; heading: string }> {
  return page.evaluate(
    ({ frame, id }) => {
      const track = document.querySelector(
        `${frame} .viewport-canvas [data-node-id="${id}"]`,
      ) as HTMLElement | null;
      if (!track) return { index: -1, heading: '' };
      const step =
        track.children.length > 1
          ? (track.children[1] as HTMLElement).offsetLeft - (track.children[0] as HTMLElement).offsetLeft
          : track.clientWidth;
      const match = /translateX\((-?[\d.]+)px\)/.exec(track.style.transform);
      // `|| 0` normalises the negative zero translateX(0px) rounds to.
      const index = match && step ? Math.round(-Number(match[1]) / step) || 0 : 0;
      const slide = track.children[index] as HTMLElement | undefined;
      const heading = slide?.querySelector('h1,h2,h3,h4,h5,h6')?.textContent?.trim() ?? '';
      return { index, heading };
    },
    { frame: DESKTOP_FRAME, id: trackId },
  );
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
      ['Padding', '20px'],
      ['Max Width', '1200px'],
      ['Width', '100%'],
      ['Align Self', 'Center', 'enum'],
      ['Direction', 'Row', 'enum'],
      ['Justify', 'Space Between', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Gap', '24px'],
      ['Border Width', '1px'],
      ['Border Color', '#1c1c1c', 'color'],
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

  await test.step('build the hero carousel from the Carousel preset', async () => {
    await addStyled(page, 'Body', 'Main', 'Page main', [
      ['Display', 'Flex', 'enum'],
      ['Direction', 'Column', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Padding', '0px'],
      ['Gap', '0px'],
    ]);
    await addStyled(page, 'Page main', 'Section', 'Hero band', [
      ['Background', '#000000', 'color'],
      ['Padding', '32px'],
      ['Max Width', '1200px'],
      ['Width', '100%'],
      ['Gap', '24px'],
      ['Align', 'Flex Start', 'enum'],
    ]);

    // The Carousel preset is a plain node group: a hidden-overflow Slides
    // track, one slide per featured game, prev/next buttons and indexed dots
    // whose carousel actions target the track.
    await addNode(page, 'Hero band', 'Carousel', 'Hero carousel');
    await setProps(page, [
      ['Width', '100%'],
      ['Padding', '0px'],
      ['Gap', '16px'],
    ]);
    await renameNode(page, 'Slides', 'Hero slides');
    await setProps(page, [
      ['Width', '100%'],
      ['Gap', '0px'],
      ['Padding', '0px'],
      ['Background', '#0d0d0d', 'color'],
      ['Align', 'Stretch', 'enum'],
    ]);

    const slideProps: PropEntry[] = [
      ['Width', '100%'],
      ['Shrink', '0', 'number'],
      ['Padding', '56px'],
      ['Min Height', '440px'],
      ['Gap', '20px'],
      ['Justify', 'Flex End', 'enum'],
      ['Align', 'Flex Start', 'enum'],
      ['Position', 'Relative', 'enum'],
      ['Overflow', 'Hidden', 'enum'],
      ['Background', '#0d0d0d', 'color'],
      ['Corner Radius', '0px'],
    ];
    const headingProps: PropEntry[] = [
      ['Font Size', ACTIVISION_CONTENT.heroFontSize],
      ['Weight', 'Extra Bold', 'enum'],
      ['Line Height', '1.05em'],
      ['Text Color', '#ffffff', 'color'],
      ['Max Width', '760px'],
      ['Margin', '0px'],
    ];
    const kickerProps = (text: string): PropEntry[] => [
      ['Text', text],
      ['Font Size', '12px'],
      ['Weight', 'Bold', 'enum'],
      ['Text Color', '#0768af', 'color'],
      ['Margin', '0px'],
    ];
    const taglineProps = (text: string): PropEntry[] => [
      ['Text', text],
      ['Font Size', '18px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Max Width', '560px'],
      ['Margin', '0px'],
    ];
    const actionsProps: PropEntry[] = [
      ['Direction', 'Row', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Gap', '12px'],
      ['Padding', '0px'],
    ];
    const primaryCtaProps = (label: string): PropEntry[] => [
      ['Label', label],
      ['Background', '#0768af', 'color'],
      ['Text Color', '#ffffff', 'color'],
      ['Padding', '12px'],
      ['Corner Radius', '2px'],
      ['Weight', 'Semibold', 'enum'],
    ];

    // Licensed Activision photos as a dark background layer behind each
    // slide's copy, anchored to the slide so the hero reads as key art.
    const heroArtwork = [
      'assets/gamescom-booth.jpg',
      'assets/e3-booth.jpg',
      'assets/activision-headquarters.jpg',
      'assets/gamescom-booth.jpg',
    ];
    const artworkProps = (url: string): PropEntry[] => [
      ['Image URL', url],
      ['Description', ''],
      ['Anchor', 'Stretch', 'enum'],
      ['Offset X', '0px'],
      ['Offset Y', '0px'],
      ['Width', '100%'],
      ['Height', '100%'],
      ['Fit', 'Cover', 'enum'],
      ['Stack Order (Z)', '-1', 'number'],
      ['Opacity', '0.4', 'number'],
      ['Corner Radius', '0px'],
    ];

    // Slides 1-3 come with the preset; rename their parts and fill real copy.
    for (const [index, presetName] of ['Slide one', 'Slide two', 'Slide three'].entries()) {
      const slide = ACTIVISION_CONTENT.heroSlides[index];
      const name = `Hero slide ${index + 1}`;
      await renameNode(page, presetName, name);
      await openInspectorGroup(page, 'Advanced');
      await setProps(page, slideProps);

      const headingName = index === 0 ? 'Hero heading' : `${name} heading`;
      await renameNode(page, `${presetName} Heading`, headingName);
      await setProps(page, [['Text', slide.title], ...headingProps]);

      await renameNode(page, `${presetName} Text`, `${name} tagline`);
      await setProps(page, taglineProps(slide.tagline));

      // The preset slide has no kicker: add one and lift it above the heading.
      await addStyled(page, name, 'Paragraph', `${name} kicker`, kickerProps(slide.kicker));
      await moveNodeUp(page, 2);

      await addStyled(page, name, 'Stack', `${name} actions`, actionsProps);
      await addStyled(page, `${name} actions`, 'Button', `${name} CTA`, primaryCtaProps(slide.cta));
      if (slide.secondaryCta) {
        await addStyled(page, `${name} actions`, 'Button', `${name} secondary CTA`, [
          ['Label', slide.secondaryCta],
          ['Text Color', '#ffffff', 'color'],
          ['Border Width', '1px'],
          ['Border Color', '#ffffff', 'color'],
          ['Border Style', 'Solid', 'enum'],
          ['Padding', '12px'],
          ['Corner Radius', '2px'],
          ['Weight', 'Semibold', 'enum'],
        ]);
      }
      await addStyled(page, name, 'Image', `${name} artwork`, artworkProps(heroArtwork[index]));
    }

    // The preset ships three slides; the fourth is a plain Stack appended to
    // the same track, authored in reading order.
    const fourth = ACTIVISION_CONTENT.heroSlides[3];
    await addNode(page, 'Hero slides', 'Stack', 'Hero slide 4');
    await openInspectorGroup(page, 'Advanced');
    await setProps(page, slideProps);
    await addStyled(page, 'Hero slide 4', 'Paragraph', 'Hero slide 4 kicker', kickerProps(fourth.kicker));
    await addStyled(page, 'Hero slide 4', 'Heading', 'Hero slide 4 heading', [
      ['Text', fourth.title],
      ...headingProps,
    ]);
    await addStyled(page, 'Hero slide 4', 'Paragraph', 'Hero slide 4 tagline', taglineProps(fourth.tagline));
    await addStyled(page, 'Hero slide 4', 'Stack', 'Hero slide 4 actions', actionsProps);
    await addStyled(page, 'Hero slide 4 actions', 'Button', 'Hero slide 4 CTA', primaryCtaProps(fourth.cta));
    await addStyled(page, 'Hero slide 4', 'Image', 'Hero slide 4 artwork', artworkProps(heroArtwork[3]));

    // Circular arrow buttons and thin dot indicators. The arrow button keeps
    // its "Previous"/"Next" label as the accessible name (font size 0 hides the
    // text visually) and shows a chevron image instead; the dot text colour
    // doubles as the active outline colour Preview draws around the current dot.
    const roundControlProps: PropEntry[] = [
      ['Width', '48px'],
      ['Height', '48px'],
      ['Padding', '0px'],
      ['Corner Radius', '999px'],
      ['Background', '#111111', 'color'],
      ['Text Color', '#ffffff', 'color'],
      ['Border Width', '1px'],
      ['Border Color', '#333333', 'color'],
      ['Weight', 'Bold', 'enum'],
      ['Font Size', '0px'],
      ['Display', 'Flex', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Justify', 'Center', 'enum'],
      ['Gap', '0px'],
    ];
    const arrowProps = (url: string): PropEntry[] => [
      ['Image URL', url],
      ['Description', ''],
      ['Width', '16px'],
      ['Height', '16px'],
      ['Fit', 'Contain', 'enum'],
      ['Corner Radius', '0px'],
      ['Background', '#111111', 'color'],
      // The chevron is decoration: let clicks fall through to the button so
      // its carousel action fires in Preview.
      ['Pointer Events', 'None', 'enum'],
    ];
    const dotProps: PropEntry[] = [
      ['Width', '10px'],
      ['Height', '10px'],
      ['Padding', '0px'],
      ['Corner Radius', '999px'],
      ['Background', '#3a3a3a', 'color'],
      ['Text Color', '#0768af', 'color'],
      ['Border Width', '0px'],
      ['Font Size', '0px'],
    ];
    await renameNode(page, 'Carousel Controls', 'Hero controls');
    await setProps(page, [
      ['Direction', 'Row', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Gap', '8px'],
      ['Padding', '0px'],
    ]);
    await renameNode(page, 'Carousel Previous', 'Hero previous');
    await setProps(page, roundControlProps);
    await addStyled(page, 'Hero previous', 'Image', 'Hero previous arrow', arrowProps('assets/arrow-left.svg'));
    for (let dot = 1; dot <= 3; dot += 1) {
      await renameNode(page, `Carousel Dot ${dot}`, `Hero dot ${dot}`);
      await setProps(page, dotProps);
    }
    await renameNode(page, 'Carousel Next', 'Hero next');
    await setProps(page, roundControlProps);
    await addStyled(page, 'Hero next', 'Image', 'Hero next arrow', arrowProps('assets/arrow-right.svg'));
  });

  await test.step('build the featured games grid as typographic cards', async () => {
    await addStyled(page, 'Page main', 'Section', 'Featured games', [
      ['Background', '#000000', 'color'],
      ['Padding', '64px'],
      ['Max Width', '1200px'],
      ['Width', '100%'],
      ['Gap', '24px'],
    ]);
    await addStyled(page, 'Featured games', 'Heading', 'Featured heading', [
      ['Text', ACTIVISION_CONTENT.sectionHeadings[0]],
      ['Font Size', '30px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Line Height', '1.1'],
      ['Margin', '0px'],
      ['Order', '-1', 'number'],
    ]);
    await addStyled(page, 'Featured games', 'Grid', 'Games grid', [
      ['Columns', '3', 'number'],
      ['Gap', '20px'],
      ['Padding', '0px'],
    ]);
    for (const [index, game] of ACTIVISION_CONTENT.games.entries()) {
      const card = `Game card ${index + 1}`;
      await addStyled(page, 'Games grid', 'Article', card, [
        ['Background', '#111111', 'color'],
        ['Padding', '20px'],
        ['Gap', '10px'],
        ['Corner Radius', '4px'],
        ['Border Width', '1px'],
        ['Border Color', '#222222', 'color'],
      ]);
      await addStyled(page, card, 'Divider', `${card} accent`, [
        ['Background', '#0768af', 'color'],
        ['Height', '3px'],
        ['Width', '48px'],
        ['Margin', '0px'],
      ]);
      await addStyled(page, card, 'Heading', `${card} title`, [
        ['Text', game.title],
        ['Font Size', '18px'],
        ['Weight', 'Bold', 'enum'],
        ['Text Color', '#ffffff', 'color'],
        ['Margin', '0px'],
      ]);
      await addStyled(page, card, 'Paragraph', `${card} genre`, [
        ['Text', game.genre],
        ['Font Size', '12px'],
        ['Text Color', '#8a8f98', 'color'],
        ['Margin', '0px'],
      ]);
    }
    await addStyled(page, 'Featured games', 'Link', 'All games link', [
      ['Label', 'View All Games'],
      ['Destination', 'https://www.activision.com/games'],
      ['Text Color', '#0768af', 'color'],
      ['Font Size', '15px'],
      ['Decoration', 'None', 'enum'],
      ['Order', '1', 'number'],
    ]);
  });

  await test.step('build the Latest News & Articles list', async () => {
    await addStyled(page, 'Page main', 'Section', 'Latest news', [
      ['Background', '#000000', 'color'],
      ['Padding', '64px'],
      ['Max Width', '1200px'],
      ['Width', '100%'],
      ['Gap', '20px'],
    ]);
    await addStyled(page, 'Latest news', 'Heading', 'News heading', [
      ['Text', ACTIVISION_CONTENT.sectionHeadings[1]],
      ['Font Size', '30px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Line Height', '1.1'],
      ['Margin', '0px'],
      ['Order', '-1', 'number'],
    ]);
    await addStyled(page, 'Latest news', 'Link', 'All news link', [
      ['Label', 'All News'],
      ['Destination', 'https://blog.activision.com/'],
      ['Text Color', '#0768af', 'color'],
      ['Font Size', '15px'],
      ['Decoration', 'None', 'enum'],
    ]);
    await addStyled(page, 'Latest news', 'Stack', 'News list', [['Gap', '16px'], ['Padding', '0px']]);
    for (const [index, item] of ACTIVISION_CONTENT.news.entries()) {
      if (index > 0) {
        await addStyled(page, 'News list', 'Divider', `News divider ${index}`, [
          ['Background', '#262626', 'color'],
          ['Height', '1px'],
          ['Margin', '0px'],
        ]);
      }
      const row = `News item ${index + 1}`;
      await addStyled(page, 'News list', 'Stack', row, [['Gap', '4px'], ['Padding', '0px']]);
      await addStyled(page, row, 'Paragraph', `${row} date`, [
        ['Text', item.date],
        ['Font Size', '11px'],
        ['Text Color', '#8a8f98', 'color'],
        ['Margin', '0px'],
      ]);
      await addStyled(page, row, 'Heading', `${row} title`, [
        ['Text', item.title],
        ['Font Size', '20px'],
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
        ['Order', '1', 'number'],
      ]);
    }
  });

  await test.step('build the Support and Careers bands', async () => {
    await addStyled(page, 'Page main', 'Section', 'Support band', [
      ['Background', '#0d0d0d', 'color'],
      ['Padding', '64px'],
      ['Max Width', '1200px'],
      ['Width', '100%'],
      ['Gap', '12px'],
    ]);
    await addStyled(page, 'Support band', 'Heading', 'Support heading', [
      ['Text', ACTIVISION_CONTENT.sectionHeadings[2]],
      ['Font Size', '30px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Support band', 'Paragraph', 'Support text', [
      ['Text', 'Answers, server status and a support team one click away.'],
      ['Font Size', '15px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Support band', 'Button', 'Support button', [
      ['Label', 'Visit Support'],
      ['Background', '#0768af', 'color'],
      ['Text Color', '#ffffff', 'color'],
      ['Padding', '10px'],
      ['Corner Radius', '2px'],
      ['Align Self', 'Flex Start', 'enum'],
    ]);

    await addStyled(page, 'Page main', 'Section', 'Careers band', [
      ['Background', '#000000', 'color'],
      ['Padding', '64px'],
      ['Max Width', '1200px'],
      ['Width', '100%'],
      ['Gap', '12px'],
    ]);
    await addStyled(page, 'Careers band', 'Heading', 'Careers heading', [
      ['Text', ACTIVISION_CONTENT.sectionHeadings[3]],
      ['Font Size', '30px'],
      ['Weight', 'Extra Bold', 'enum'],
      ['Text Color', '#ffffff', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Careers band', 'Paragraph', 'Careers text', [
      ['Text', 'Join the teams that design, build and ship the games.'],
      ['Font Size', '15px'],
      ['Text Color', '#b3b6b7', 'color'],
      ['Margin', '0px'],
    ]);
    await addStyled(page, 'Careers band', 'Button', 'Join us button', [
      ['Label', 'Join Us'],
      ['Background', '#0768af', 'color'],
      ['Text Color', '#ffffff', 'color'],
      ['Padding', '10px'],
      ['Corner Radius', '2px'],
      ['Align Self', 'Flex Start', 'enum'],
    ]);
    await addStyled(page, 'Careers band', 'Paragraph', 'Teams line', [
      ['Text', 'Our teams: Game Design · Art & Animation · Production · Engineering · QA'],
      ['Font Size', '13px'],
      ['Text Color', '#8a8f98', 'color'],
      ['Margin', '0px'],
    ]);
  });

  await test.step('build the multi-column footer', async () => {
    await addStyled(page, 'Body', 'Footer', 'Site footer', [
      ['Background', '#000000', 'color'],
      ['Padding', '40px'],
      ['Max Width', '1200px'],
      ['Width', '100%'],
      ['Align Self', 'Center', 'enum'],
      ['Border Width', '1px'],
      ['Border Color', '#1c1c1c', 'color'],
      ['Gap', '24px'],
    ]);
    await addStyled(page, 'Site footer', 'Grid', 'Footer columns', [
      ['Columns', '3', 'number'],
      ['Gap', '24px'],
      ['Padding', '0px'],
    ]);
    const columns: { name: string; heading: string; links: string[] }[] = [
      { name: 'Popular column', heading: 'POPULAR GAMES', links: ['Call of Duty', 'Tony Hawk', 'Crash Bandicoot', 'Spyro', ACTIVISION_CONTENT.footerLink] },
      { name: 'Company column', heading: 'COMPANY', links: ['Press', 'Research', 'Support'] },
      { name: 'Legal column', heading: 'LEGAL', links: ['Terms of Use', 'Privacy Policy', 'Online Safety'] },
    ];
    for (const column of columns) {
      await addStyled(page, 'Footer columns', 'Stack', column.name, [['Gap', '6px'], ['Padding', '0px']]);
      await addStyled(page, column.name, 'Heading', `${column.name} heading`, [
        ['Text', column.heading],
        ['Font Size', '12px'],
        ['Weight', 'Bold', 'enum'],
        ['Text Color', '#ffffff', 'color'],
        ['Margin', '0px'],
        ['Order', '-1', 'number'],
      ]);
      for (const link of column.links) {
        await addStyled(page, column.name, 'Link', `${column.name} ${link}`, [
          ['Label', link],
          ['Destination', '#'],
          ['Text Color', '#8a8f98', 'color'],
          ['Font Size', '12px'],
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
      ['Order', '-1', 'number'],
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
        ['Padding', '16px'],
      ],
      [
        ['Direction', 'Row', 'enum'],
        ['Gap', '24px'],
        ['Padding', '20px'],
      ],
    );
    await setResponsive(page, 'Primary nav', [['Gap', '8px']], [['Gap', '16px']]);
    await setResponsive(page, 'Hero band', [['Padding', '20px']], [['Padding', '32px']]);
    await setResponsive(page, 'Hero slide 1', [['Padding', '24px']], [['Padding', '56px']]);
    await setResponsive(
      page,
      'Hero heading',
      [['Font Size', '40px']],
      [['Font Size', ACTIVISION_CONTENT.heroFontSize]],
    );
    await setResponsive(page, 'Games grid', [['Columns', '1', 'number']], [['Columns', '3', 'number']]);
    await setResponsive(page, 'Footer columns', [['Columns', '1', 'number']], [['Columns', '3', 'number']]);
    await setResponsive(page, 'Site footer', [['Padding', '24px']], [['Padding', '40px']]);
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
    await addStyled(page, 'Body', 'Main', 'Games main', [
      ['Display', 'Flex', 'enum'],
      ['Direction', 'Column', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Padding', '0px'],
      ['Gap', '0px'],
    ]);
    await addStyled(page, 'Games main', 'Section', 'Games hero', [
      ['Background', '#000000', 'color'],
      ['Padding', '48px'],
      ['Max Width', '1200px'],
      ['Width', '100%'],
      ['Gap', '16px'],
    ]);
    await addStyled(page, 'Games hero', 'Heading', 'Games title', [
      ['Text', ACTIVISION_CONTENT.gamesHeading],
      ['Font Size', '48px'],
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
      ['Padding', '48px'],
      ['Max Width', '1200px'],
      ['Width', '100%'],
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
    await addStyled(page, 'Body', 'Main', 'About main', [
      ['Display', 'Flex', 'enum'],
      ['Direction', 'Column', 'enum'],
      ['Align', 'Center', 'enum'],
      ['Padding', '0px'],
      ['Gap', '0px'],
    ]);
    await addStyled(page, 'About main', 'Section', 'About hero', [
      ['Background', '#000000', 'color'],
      ['Padding', '48px'],
      ['Max Width', '1200px'],
      ['Width', '100%'],
      ['Gap', '16px'],
    ]);
    await addStyled(page, 'About hero', 'Heading', 'About title', [
      ['Text', ACTIVISION_CONTENT.aboutHeading],
      ['Font Size', '48px'],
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
      ['Max Width', '1200px'],
      ['Width', '100%'],
      ['Gap', '16px'],
    ]);
    await addStyled(page, 'About story', 'Heading', 'Story heading', [
      ['Text', 'OUR STORY'],
      ['Font Size', '30px'],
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

  await test.step('Preview mode drives the carousel: next, prev, dot and loop', async () => {
    // Only the active breakpoint frame is interactive/accessible.
    await page.locator(`${DESKTOP_FRAME} .breakpoint-frame-header`).click();
    await expect(page.locator(`${DESKTOP_FRAME} .breakpoint-frame-header`)).toHaveAttribute(
      'aria-current',
      'true',
    );
    await selectNode(page, 'Hero slides');
    const trackId = await selectedNodeId(page);
    const canvas = canvasOf(page);
    const previewToggle = page
      .locator('.viewport-controls')
      .getByRole('button', { name: 'Edit', exact: true });
    await previewToggle.click();
    await expect(
      page.locator('.viewport-controls').getByRole('button', { name: 'Preview', exact: true }),
    ).toHaveClass(/is-on/);

    expect((await carouselPosition(page, trackId)).heading).toBe(ACTIVISION_CONTENT.heroSlides[0].title);

    await canvas.getByRole('button', { name: 'Next', exact: true }).click();
    await expect.poll(async () => (await carouselPosition(page, trackId)).index).toBe(1);
    expect((await carouselPosition(page, trackId)).heading).toBe(ACTIVISION_CONTENT.heroSlides[1].title);

    const slide2Shot = artifact('activision-carousel-slide-2.png');
    await canvas.screenshot({ path: slide2Shot });
    await testInfo.attach('activision-carousel-slide-2', { path: slide2Shot, contentType: 'image/png' });

    await canvas.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect.poll(async () => (await carouselPosition(page, trackId)).index).toBe(0);
    expect((await carouselPosition(page, trackId)).heading).toBe(ACTIVISION_CONTENT.heroSlides[0].title);

    await canvas.locator('[data-carousel-index="1"]').click();
    await expect.poll(async () => (await carouselPosition(page, trackId)).index).toBe(1);
    await expect(canvas.locator('[data-carousel-index="1"]')).toHaveAttribute('aria-current', 'true');
    await expect(canvas.locator('[data-carousel-index="0"]')).not.toHaveAttribute('aria-current', 'true');

    // Walk to the fourth slide, then wrap because the track is carousel-loop.
    await canvas.getByRole('button', { name: 'Next', exact: true }).click();
    await canvas.getByRole('button', { name: 'Next', exact: true }).click();
    await expect.poll(async () => (await carouselPosition(page, trackId)).index).toBe(3);
    expect((await carouselPosition(page, trackId)).heading).toBe(ACTIVISION_CONTENT.heroSlides[3].title);
    await canvas.getByRole('button', { name: 'Next', exact: true }).click();
    await expect.poll(async () => (await carouselPosition(page, trackId)).index).toBe(0);

    await page.locator('.viewport-controls').getByRole('button', { name: 'Preview', exact: true }).click();
    await expect(
      page.locator('.viewport-controls').getByRole('button', { name: 'Edit', exact: true }),
    ).toBeVisible();
  });

  await test.step('Mobile breakpoint renders home and captures a screenshot', async () => {
    const mobileFrame = page.locator('.breakpoint-frame[aria-label="Mobile, 375px"]');
    const mobileCanvas = mobileFrame.locator('.viewport-canvas');
    // Only the active frame is interactive; activate Mobile first like a user.
    await mobileFrame.locator('.breakpoint-frame-header').click();
    await expect(mobileFrame.locator('.breakpoint-frame-header')).toHaveAttribute('aria-current', 'true');

    // Measure in Preview, not Edit: the editor deliberately opens authored
    // overflow containers (like the carousel track) so their clipped children
    // stay selectable, which would report the whole track's content as
    // overflow. Preview keeps the real clipped layout. Also measure before
    // selecting a node: the selection outline and resize handles are canvas
    // chrome, not page content, and they extend a few pixels past a
    // full-width selected element.
    const viewportControls = page.locator('.viewport-controls');
    await viewportControls.getByRole('button', { name: 'Edit', exact: true }).click();
    const overflowPx = await mobileCanvas.evaluate((el) => {
      const content = el.querySelector('.frame-content');
      return content ? Math.max(0, content.scrollWidth - el.clientWidth) : 0;
    });
    expect(overflowPx, 'Mobile home page must not overflow horizontally').toBeLessThanOrEqual(1);
    await viewportControls.getByRole('button', { name: 'Preview', exact: true }).click();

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
    for (const slide of ACTIVISION_CONTENT.heroSlides.slice(1)) {
      expect.soft(home, `hero carousel should export slide "${slide.title}"`).toContain(slide.title);
    }
    const runtime = files['runtime.js'] ? decoder.decode(files['runtime.js']) : '';
    expect.soft(runtime, 'carousel interactions should ship the runtime').toContain('carousel-next');
    expect.soft(runtime, 'carousel dots should ship go-to actions').toContain('carousel-go-to');
    expect.soft(decoder.decode(files['games/index.html'])).toContain(ACTIVISION_CONTENT.gamesHeading);
    expect.soft(decoder.decode(files['about/index.html'])).toContain(ACTIVISION_CONTENT.aboutHeading);
    expect.soft(files['assets/activision-logo.svg'], 'logo asset should ship with the site').toBeTruthy();

    if (ARTIFACT_DIR) {
      mkdirSync(ARTIFACT_DIR, { recursive: true });
      writeFileSync(join(ARTIFACT_DIR, 'activision-site.zip'), bytes);
    }
  });
});


