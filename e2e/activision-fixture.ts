import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Media and copy for the Activision.com recreation end-to-end test.
 *
 * The project itself is authored through the Website Builder UI by the test -
 * this module only supplies the licensed media bytes (imported through the
 * Assets panel like a user would) and the short labels the assertions share.
 * No project bundle is hand-authored here.
 *
 * Media: the Activision Blizzard wordmark is public domain on Wikimedia
 * Commons; the booth / headquarters photos are Commons files used under their
 * stated Creative Commons licences with visible attribution on the page.
 */

export const ACTIVISION_CONTENT = {
  heroHeading: 'CALL OF DUTY: MODERN WARFARE 4',
  heroHeadingEdited: 'CALL OF DUTY: MODERN WARFARE 4 SEASON 1',
  heroFontSize: '64px',
  heroFontSizeEdited: '72px',
  heroKicker: 'FEATURED',
  heroTagline: 'First-person action, a new campaign and multiplayer for every platform.',
  /** Featured lineup shown in the hero carousel, one slide each. */
  heroSlides: [
    {
      kicker: 'FEATURED',
      title: 'CALL OF DUTY: MODERN WARFARE 4',
      tagline: 'First-person action, a new campaign and multiplayer for every platform.',
      cta: 'Get Now',
      secondaryCta: 'Visit Site',
    },
    {
      kicker: 'NEW RELEASE',
      title: 'SPYRO: A REALM BEYOND',
      tagline: 'A familiar purple dragon, a brand-new realm and a platforming adventure for all ages.',
      cta: 'Play Now',
      secondaryCta: null,
    },
    {
      kicker: 'REMASTERED',
      title: "TONY HAWK'S PRO SKATER 3 + 4",
      tagline: 'Two classic skate games rebuilt with new parks and the whole roster back on the board.',
      cta: 'Pre-Order',
      secondaryCta: null,
    },
    {
      kicker: 'PLAY FREE',
      title: 'CRASH TEAM RUMBLE',
      tagline: 'Team multiplayer mayhem: grab the wumpa, hold the zone and rumble online.',
      cta: 'Play Free',
      secondaryCta: null,
    },
  ],
  navLabels: ['Games', 'About', 'Careers', 'Support'],
  utilityLabels: ['Login', 'Sign Up'],
  sectionHeadings: ['FEATURED GAMES', 'LATEST NEWS & ARTICLES', "WE'RE HERE TO HELP", 'HAVE FUN. MAKE GAMES.'],
  gamesHeading: 'GAMES',
  aboutHeading: 'ABOUT US',
  games: [
    { title: 'Call of Duty: Modern Warfare 4', genre: 'First-person action' },
    { title: 'Spyro: A Realm Beyond', genre: 'Platform adventure' },
    { title: "Tony Hawk's Pro Skater 3 + 4", genre: 'Skateboarding' },
    { title: 'Crash Team Rumble', genre: 'Team multiplayer' },
    { title: 'The Simpsons: Hit & Run', genre: 'Action adventure' },
    { title: 'Call of Duty: Mobile', genre: 'Mobile shooter' },
  ],
  news: [
    { date: 'DEC 14, 2026', title: 'Taking Call of Duty storytelling further' },
    { date: 'DEC 10, 2026', title: 'Spyro returns in A Realm Beyond' },
    { date: 'DEC 03, 2026', title: 'Halo development finds a new studio' },
  ],
  footerColumn: 'Popular Games',
  footerLink: 'Sekiro',
  logoCredit: 'Wordmark: Wikimedia Commons, public domain.',
  hqCaption: 'Activision headquarters. Photo: Wikimedia Commons, CC BY-SA 3.0.',
  e3Caption: 'E3 2011 Activision booth. Photo: Wikimedia Commons, CC BY 2.0.',
  gamescomCaption: 'Gamescom 2013 booth. Photo: Wikimedia Commons, CC BY-SA 3.0.',
} as const;

export interface ActivisionMedia {
  /** Asset path inside the project. */
  path: string;
  /** File name on disk in e2e/fixtures/activision. */
  file: string;
  mime: string;
  source: string;
  license: string;
  /** Visible attribution caption used on the page. */
  caption: string;
}

export const ACTIVISION_MEDIA: readonly ActivisionMedia[] = [
  {
    path: 'assets/activision-logo.svg',
    file: 'activision-logo.svg',
    mime: 'image/svg+xml',
    source: 'Wikimedia Commons',
    license: 'Public domain',
    caption: ACTIVISION_CONTENT.logoCredit,
  },
  {
    path: 'assets/activision-headquarters.jpg',
    file: 'activision-headquarters.jpg',
    mime: 'image/jpeg',
    source: 'Wikimedia Commons',
    license: 'CC BY-SA 3.0',
    caption: ACTIVISION_CONTENT.hqCaption,
  },
  {
    path: 'assets/e3-booth.jpg',
    file: 'e3-booth.jpg',
    mime: 'image/jpeg',
    source: 'Wikimedia Commons',
    license: 'CC BY 2.0',
    caption: ACTIVISION_CONTENT.e3Caption,
  },
  {
    path: 'assets/gamescom-booth.jpg',
    file: 'gamescom-booth.jpg',
    mime: 'image/jpeg',
    source: 'Wikimedia Commons',
    license: 'CC BY-SA 3.0',
    caption: ACTIVISION_CONTENT.gamescomCaption,
  },
  {
    path: 'assets/arrow-left.svg',
    file: 'arrow-left.svg',
    mime: 'image/svg+xml',
    source: 'Authored for this demo',
    license: 'CC0',
    caption: '',
  },
  {
    path: 'assets/arrow-right.svg',
    file: 'arrow-right.svg',
    mime: 'image/svg+xml',
    source: 'Authored for this demo',
    license: 'CC0',
    caption: '',
  },
];

const ASSET_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'activision');

/** Media files ready for a Playwright `setInputFiles` call on the Assets panel. */
export function activisionAssetFiles(): { name: string; mimeType: string; buffer: Buffer }[] {
  return ACTIVISION_MEDIA.map((media) => ({
    name: media.file,
    mimeType: media.mime,
    buffer: readFileSync(join(ASSET_DIR, media.file)),
  }));
}
