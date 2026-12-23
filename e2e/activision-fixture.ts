import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNode } from '../src/core/document';
import { createPage, createProject } from '../src/core/project';
import { projectToFiles, type FileTree, type ProjectBundle } from '../src/core/projectFiles';
import type { PageFile, SceneNode } from '../src/core/types';
import { registerBuiltinNodes } from '../src/elements';

/**
 * Activision-style marketing site fixture for the end-to-end UX test.
 *
 * Everything is built with the app's real node factories, page factories and
 * serializers, so the fixture exercises the same data model an imported ZIP
 * would. Media is bundled locally (no network in the test): the Activision
 * Blizzard wordmark is public domain from Wikimedia Commons, the three booth /
 * headquarters photos are Wikimedia Commons files used under their stated
 * Creative Commons licences, with visible attribution on the pages.
 */

registerBuiltinNodes();

export const ACTIVISION_IDS = {
  homeHeroHeading: 'home-hero-heading',
  homeFeaturedGrid: 'home-featured-grid',
  gamesHeading: 'games-heading',
  aboutHeading: 'about-heading',
} as const;

export const ACTIVISION_CONTENT = {
  heroHeading: 'WE MAKE THE IMPOSSIBLE PLAYABLE',
  heroHeadingEdited: 'WE MAKE THE IMPOSSIBLE PLAYABLE.',
  heroFontSize: '64px',
  heroFontSizeEdited: '72px',
  tagline: 'Games for every kind of player, from the couch to the world stage.',
  featuredHeading: 'FEATURED FRANCHISES',
  newsHeading: 'LATEST NEWS',
  gamesHeading: 'GAMES',
  gamesIntro:
    'From first-person action to party games, our line-up is built for players who like their worlds a little larger than life.',
  aboutHeading: 'ABOUT US',
  aboutIntro:
    'We are a fan-made recreation of an Activision-style marketing site, built entirely with the Website Builder node editor.',
  hqCaption: 'Activision headquarters. Photo: Wikimedia Commons, CC BY-SA 3.0.',
  e3Caption: 'E3 2011 Activision booth. Photo: Wikimedia Commons, CC BY 2.0.',
  gamescomCaption: 'Gamescom 2013 booth. Photo: Wikimedia Commons, CC BY-SA 3.0.',
  logoCredit: 'Wordmark: Wikimedia Commons, public domain.',
} as const;

const HOME_ID = 'home';
const GAMES_ID = 'games';
const ABOUT_ID = 'about';

const ASSET_DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'activision');

const ASSET_FILES = {
  'assets/activision-logo.svg': {
    file: 'activision-logo.svg',
    name: 'activision-logo.svg',
    mime: 'image/svg+xml',
  },
  'assets/activision-headquarters.jpg': {
    file: 'activision-headquarters.jpg',
    name: 'activision-headquarters.jpg',
    mime: 'image/jpeg',
  },
  'assets/e3-booth.jpg': { file: 'e3-booth.jpg', name: 'e3-booth.jpg', mime: 'image/jpeg' },
  'assets/gamescom-booth.jpg': {
    file: 'gamescom-booth.jpg',
    name: 'gamescom-booth.jpg',
    mime: 'image/jpeg',
  },
} as const;

/** Media provenance, repeated in the pages' visible attribution captions. */
export const ACTIVISION_MEDIA_LICENSES = [
  { path: 'assets/activision-logo.svg', source: 'Wikimedia Commons', license: 'Public domain' },
  { path: 'assets/activision-headquarters.jpg', source: 'Wikimedia Commons', license: 'CC BY-SA 3.0' },
  { path: 'assets/e3-booth.jpg', source: 'Wikimedia Commons', license: 'CC BY 2.0' },
  { path: 'assets/gamescom-booth.jpg', source: 'Wikimedia Commons', license: 'CC BY-SA 3.0' },
] as const;

type Props = Record<string, string | number | boolean>;

/** `createNode` with defaults kept, props merged and children attached. */
function make(type: string, props: Props = {}, children: SceneNode[] = [], extra: Partial<SceneNode> = {}): SceneNode {
  const base = createNode(type);
  return { ...base, ...extra, props: { ...base.props, ...props }, children };
}

const DARK_BG = '#0b0b12';
const PANEL_BG = '#151525';
const MUTED = '#b9b9cc';
const FAINT = '#8b8ba3';
const BORDER = '#26263a';

/**
 * Mobile-only override bucket (375px frame), merged through `make`. The
 * cascade is mobile-first, so a Mobile value also applies at wider frames
 * unless the Tablet breakpoint restores the base value.
 */
function mobileOnly(mobileProps: Props, tabletProps: Props): Partial<SceneNode> {
  return { overrides: { mobile: mobileProps, tablet: tabletProps } };
}

function siteHeader(): SceneNode {
  return make(
    'header',
    {
      padding: '18px 48px',
      'background-color': '#0d0d16',
      direction: 'row',
      justify: 'space-between',
      align: 'center',
      'border-width': '0px 0px 1px 0px',
      'border-color': BORDER,
      'border-style': 'solid',
    },
    [
      make('stack', { direction: 'row', align: 'center', gap: '12px', padding: '0px' }, [
        make('image', {
          src: 'assets/activision-logo.svg',
          alt: 'Activision logo',
          width: '44px',
          height: '44px',
          'object-fit': 'contain',
          'background-color': 'transparent',
          'border-radius': '0px',
        }),
        make('heading', {
          text: 'ACTIVISION',
          'font-size': '22px',
          'font-weight': '800',
          margin: '0px',
          color: '#ffffff',
        }),
      ]),
      make('nav', { direction: 'row', gap: '28px', padding: '0px', align: 'center' }, [
        make('link', {
          text: 'Games',
          'href-page-id': GAMES_ID,
          'font-size': '15px',
          'font-weight': '600',
          color: '#ffffff',
          'text-decoration': 'none',
        }),
        make('link', {
          text: 'About',
          'href-page-id': ABOUT_ID,
          'font-size': '15px',
          'font-weight': '600',
          color: '#ffffff',
          'text-decoration': 'none',
        }),
      ], mobileOnly({ gap: '16px' }, { gap: '28px' })),
    ],
    mobileOnly({ padding: '14px 20px' }, { padding: '18px 48px' }),
  );
}

function siteFooter(): SceneNode {
  return make(
    'footer',
    {
      padding: '32px 48px',
      'background-color': '#0d0d16',
      'border-width': '1px 0px 0px 0px',
      'border-color': BORDER,
      'border-style': 'solid',
      gap: '8px',
    },
    [
      make('paragraph', {
        text: 'A fan-made marketing site demo. Not affiliated with Activision Publishing.',
        'font-size': '12px',
        color: FAINT,
        margin: '0px',
      }),
      make('paragraph', {
        text: `${ACTIVISION_CONTENT.logoCredit} ${ACTIVISION_CONTENT.hqCaption} ${ACTIVISION_CONTENT.e3Caption} ${ACTIVISION_CONTENT.gamescomCaption}`,
        'font-size': '12px',
        color: FAINT,
        margin: '0px',
      }),
    ],
    mobileOnly({ padding: '24px 20px' }, { padding: '32px 48px' }),
  );
}

function photoCard(options: {
  src: string;
  alt: string;
  title: string;
  blurb: string;
  attribution: string;
  imageHeight?: string;
}): SceneNode {
  return make(
    'article',
    {
      'background-color': PANEL_BG,
      'border-radius': '16px',
      padding: '0px',
      gap: '0px',
      overflow: 'hidden',
      'border-width': '1px',
      'border-color': BORDER,
      'border-style': 'solid',
    },
    [
      make('image', {
        src: options.src,
        alt: options.alt,
        width: '100%',
        height: options.imageHeight ?? '200px',
        'object-fit': 'cover',
        'border-radius': '0px',
        'background-color': '#1b1b2e',
      }),
      make('stack', { padding: '20px', gap: '8px' }, [
        make('heading', { text: options.title, 'font-size': '22px', 'font-weight': '700', margin: '0px', color: '#ffffff' }),
        make('paragraph', { text: options.blurb, 'font-size': '14px', 'line-height': '1.5', color: MUTED, margin: '0px' }),
        make('paragraph', { text: options.attribution, 'font-size': '11px', color: FAINT, margin: '0px' }),
      ]),
    ],
  );
}

function newsItem(title: string, body: string): SceneNode {
  return make('stack', { gap: '6px', padding: '0px' }, [
    make('heading', { text: title, 'font-size': '22px', 'font-weight': '700', margin: '0px', color: '#ffffff' }),
    make('paragraph', { text: body, 'font-size': '15px', color: MUTED, margin: '0px' }),
  ]);
}

function buildHomePage(): PageFile {
  const heroHeading = make(
    'heading',
    {
      text: ACTIVISION_CONTENT.heroHeading,
      'font-size': ACTIVISION_CONTENT.heroFontSize,
      'font-weight': '900',
      'line-height': '1.05',
      margin: '0px',
      color: '#ffffff',
      'max-width': '900px',
    },
    [],
    {
      id: ACTIVISION_IDS.homeHeroHeading,
      name: 'Hero heading',
      overrides: { mobile: { 'font-size': '40px' }, tablet: { 'font-size': '64px' } },
    },
  );

  const page = createPage({
    id: HOME_ID,
    name: 'Home',
    slug: '',
    title: 'Activision-style | Home',
    description: ACTIVISION_CONTENT.tagline,
  });
  return {
    ...page,
    root: {
      ...page.root,
      props: {
        ...page.root.props,
        'background-color': DARK_BG,
        color: '#f4f4f8',
        padding: '0px',
        gap: '0px',
      },
      children: [
        siteHeader(),
        make('main', { padding: '0px', gap: '0px' }, [
          make(
            'section',
            {
              padding: '72px 48px',
              gap: '20px',
              'background-color': '#12121f',
              align: 'flex-start',
            },
            [
              make('image', {
                src: 'assets/activision-logo.svg',
                alt: 'Activision logo',
                width: '180px',
                height: '180px',
                'object-fit': 'contain',
                'background-color': 'transparent',
                'border-radius': '0px',
              }),
              heroHeading,
              make('paragraph', {
                text: ACTIVISION_CONTENT.tagline,
                'font-size': '20px',
                color: MUTED,
                'max-width': '640px',
                margin: '0px',
              }),
              make('stack', { direction: 'row', gap: '16px', padding: '0px' }, [
                make('button', { text: 'Explore games', 'background-color': '#d81f26', color: '#ffffff' }),
                make(
                  'button',
                  {
                    text: 'Our story',
                    'background-color': 'transparent',
                    color: '#ffffff',
                    'border-width': '1px',
                    'border-color': '#ffffff',
                    'border-style': 'solid',
                  },
                ),
              ], mobileOnly({ direction: 'column', align: 'flex-start' }, { direction: 'row', align: 'stretch' })),
            ],
            mobileOnly({ padding: '48px 20px', gap: '16px' }, { padding: '72px 48px', gap: '20px' }),
          ),
          make('section', { padding: '56px 48px', gap: '24px', 'background-color': DARK_BG }, [
            make(
              'heading',
              {
                text: ACTIVISION_CONTENT.featuredHeading,
                'font-size': '36px',
                'font-weight': '800',
                margin: '0px',
                color: '#ffffff',
              },
              [],
              mobileOnly({ 'font-size': '28px' }, { 'font-size': '36px' }),
            ),
            make(
              'grid',
              { columns: 3, gap: '24px', padding: '0px' },
              [
                photoCard({
                  src: 'assets/e3-booth.jpg',
                  alt: 'E3 2011 Activision booth',
                  title: 'Action & adventure',
                  blurb: 'Big worlds, sharp controls and stories that keep you up past midnight.',
                  attribution: ACTIVISION_CONTENT.e3Caption,
                }),
                photoCard({
                  src: 'assets/gamescom-booth.jpg',
                  alt: 'Gamescom 2013 Activision booth',
                  title: 'Esports & events',
                  blurb: 'Stages, crowds and the players who make every show worth watching.',
                  attribution: ACTIVISION_CONTENT.gamescomCaption,
                }),
                photoCard({
                  src: 'assets/activision-headquarters.jpg',
                  alt: 'Activision headquarters building',
                  title: 'Behind the scenes',
                  blurb: 'The studios, teams and tools that turn an idea into a playable world.',
                  attribution: ACTIVISION_CONTENT.hqCaption,
                }),
              ],
              {
                id: ACTIVISION_IDS.homeFeaturedGrid,
                name: 'Featured grid',
                overrides: { mobile: { columns: 1 }, tablet: { columns: 3 } },
              },
            ),
          ], mobileOnly({ padding: '40px 20px' }, { padding: '56px 48px' })),
          make('section', { padding: '56px 48px', gap: '20px', 'background-color': '#101018' }, [
            make(
              'heading',
              {
                text: ACTIVISION_CONTENT.newsHeading,
                'font-size': '36px',
                'font-weight': '800',
                margin: '0px',
                color: '#ffffff',
              },
              [],
              mobileOnly({ 'font-size': '28px' }, { 'font-size': '36px' }),
            ),
            make('stack', { gap: '20px', padding: '0px' }, [
              newsItem('Season update rolls out this week', 'New maps, a fresh playlist and quality-of-life fixes for every platform.'),
              make('divider', { 'border-color': BORDER }),
              newsItem('Community spotlight: speedrunners', 'We sat down with the players shaving seconds off the leaderboard.'),
              make('divider', { 'border-color': BORDER }),
              newsItem('Careers at the studio', 'Designers, engineers and artists: come build the next world with us.'),
            ]),
          ], mobileOnly({ padding: '40px 20px' }, { padding: '56px 48px' })),
        ]),
        siteFooter(),
      ],
    },
  };
}

function buildGamesPage(): PageFile {
  const page = createPage({ id: GAMES_ID, name: 'Games', slug: 'games', title: 'Activision-style | Games' });
  return {
    ...page,
    root: {
      ...page.root,
      props: { ...page.root.props, 'background-color': DARK_BG, color: '#f4f4f8', padding: '0px', gap: '0px' },
      children: [
      siteHeader(),
      make('main', { padding: '0px', gap: '0px' }, [
        make('section', { padding: '56px 48px', gap: '16px', 'background-color': '#12121f' }, [
          make(
            'heading',
            { text: ACTIVISION_CONTENT.gamesHeading, 'font-size': '72px', 'font-weight': '900', margin: '0px' },
            [],
            {
              id: ACTIVISION_IDS.gamesHeading,
              name: 'Games heading',
              overrides: { mobile: { 'font-size': '44px' }, tablet: { 'font-size': '72px' } },
            },
          ),
          make('paragraph', {
            text: ACTIVISION_CONTENT.gamesIntro,
            'font-size': '18px',
            color: MUTED,
            'max-width': '720px',
            margin: '0px',
          }),
        ], mobileOnly({ padding: '40px 20px' }, { padding: '56px 48px' })),
        make('section', { padding: '56px 48px', gap: '24px', 'background-color': DARK_BG }, [
          make('heading', { text: 'LINE-UP', 'font-size': '36px', 'font-weight': '800', margin: '0px', color: '#ffffff' }),
          make('grid', { columns: 3, gap: '24px', padding: '0px' }, [
            photoCard({
              src: 'assets/e3-booth.jpg',
              alt: 'E3 2011 Activision booth',
              title: 'Action & adventure',
              blurb: 'Fast, cinematic campaigns and multiplayer that rewards teamwork.',
              attribution: ACTIVISION_CONTENT.e3Caption,
            }),
            photoCard({
              src: 'assets/gamescom-booth.jpg',
              alt: 'Gamescom 2013 Activision booth',
              title: 'Esports & events',
              blurb: 'Arena-ready competition, from the first round to the grand final.',
              attribution: ACTIVISION_CONTENT.gamescomCaption,
            }),
            photoCard({
              src: 'assets/activision-headquarters.jpg',
              alt: 'Activision headquarters building',
              title: 'Studio life',
              blurb: 'Where the teams behind the games plan, playtest and ship.',
              attribution: ACTIVISION_CONTENT.hqCaption,
            }),
          ], mobileOnly({ columns: 1 }, { columns: 3 })),
        ], mobileOnly({ padding: '40px 20px' }, { padding: '56px 48px' })),
        make('section', { padding: '0px 48px 56px', gap: '12px', 'background-color': DARK_BG }, [
          make('heading', { text: 'PLAYER SUPPORT', 'font-size': '28px', 'font-weight': '800', margin: '0px', color: '#ffffff' }),
          make('paragraph', {
            text: 'Need a hand? Browse troubleshooting guides, or reach out to the community team.',
            'font-size': '16px',
            color: MUTED,
            margin: '0px',
          }),
          make('link', { text: 'Visit support', href: 'https://example.com/support', 'font-size': '16px', color: '#ff6b6b' }),
        ], mobileOnly({ padding: '0px 20px 40px' }, { padding: '0px 48px 56px' })),
      ]),
      siteFooter(),
    ],
  },
};
}

function buildAboutPage(): PageFile {
  const page = createPage({ id: ABOUT_ID, name: 'About', slug: 'about', title: 'Activision-style | About' });
  return {
    ...page,
    root: {
      ...page.root,
      props: { ...page.root.props, 'background-color': DARK_BG, color: '#f4f4f8', padding: '0px', gap: '0px' },
      children: [
      siteHeader(),
      make('main', { padding: '0px', gap: '0px' }, [
        make('section', { padding: '56px 48px', gap: '16px', 'background-color': '#12121f' }, [
          make(
            'heading',
            { text: ACTIVISION_CONTENT.aboutHeading, 'font-size': '72px', 'font-weight': '900', margin: '0px' },
            [],
            {
              id: ACTIVISION_IDS.aboutHeading,
              name: 'About heading',
              overrides: { mobile: { 'font-size': '44px' }, tablet: { 'font-size': '72px' } },
            },
          ),
          make('paragraph', {
            text: ACTIVISION_CONTENT.aboutIntro,
            'font-size': '18px',
            color: MUTED,
            'max-width': '760px',
            margin: '0px',
          }),
        ], mobileOnly({ padding: '40px 20px' }, { padding: '56px 48px' })),
        make('section', { padding: '56px 48px', gap: '20px', 'background-color': DARK_BG }, [
          make('heading', { text: 'Our story', 'font-size': '32px', 'font-weight': '800', margin: '0px', color: '#ffffff' }),
          make('paragraph', {
            text: 'What started as a handful of arcade cabinets grew into a global publisher: studios on several continents, a catalogue spanning generations of hardware, and communities that keep every title alive long after launch.',
            'font-size': '16px',
            'line-height': '1.7',
            color: MUTED,
            margin: '0px',
          }),
          make('paragraph', {
            text: 'This demo page is not the real company site. It recreates the feel of a publisher marketing site with original copy, licensed photography and the Website Builder editor.',
            'font-size': '16px',
            'line-height': '1.7',
            color: MUTED,
            margin: '0px',
          }),
          make('image', {
            src: 'assets/activision-headquarters.jpg',
            alt: 'Activision headquarters building',
            width: '100%',
            height: '320px',
            'object-fit': 'cover',
            'border-radius': '16px',
          }),
          make('paragraph', {
            text: ACTIVISION_CONTENT.hqCaption,
            'font-size': '12px',
            color: FAINT,
            margin: '0px',
          }),
        ], mobileOnly({ padding: '40px 20px' }, { padding: '56px 48px' })),
        make('section', { padding: '0px 48px 56px', gap: '16px', 'background-color': DARK_BG }, [
          make('heading', { text: 'What we value', 'font-size': '32px', 'font-weight': '800', margin: '0px', color: '#ffffff' }),
          make('grid', { columns: 3, gap: '24px', padding: '0px' }, [
            make('stack', { 'background-color': PANEL_BG, padding: '24px', gap: '8px', 'border-radius': '16px' }, [
              make('heading', { text: 'Players first', 'font-size': '22px', margin: '0px', color: '#ffffff' }),
              make('paragraph', { text: 'Every decision starts with the person holding the controller.', 'font-size': '14px', color: MUTED, margin: '0px' }),
            ]),
            make('stack', { 'background-color': PANEL_BG, padding: '24px', gap: '8px', 'border-radius': '16px' }, [
              make('heading', { text: 'Craft matters', 'font-size': '22px', margin: '0px', color: '#ffffff' }),
              make('paragraph', { text: 'Small details compound into worlds that feel real.', 'font-size': '14px', color: MUTED, margin: '0px' }),
            ]),
            make('stack', { 'background-color': PANEL_BG, padding: '24px', gap: '8px', 'border-radius': '16px' }, [
              make('heading', { text: 'Better together', 'font-size': '22px', margin: '0px', color: '#ffffff' }),
              make('paragraph', { text: 'Great games come from teams that trust each other.', 'font-size': '14px', color: MUTED, margin: '0px' }),
            ]),
          ], mobileOnly({ columns: 1 }, { columns: 3 })),
        ], mobileOnly({ padding: '0px 20px 40px' }, { padding: '0px 48px 56px' })),
      ]),
      siteFooter(),
    ],
  },
};
}

/** Build the complete project bundle (project + pages + licensed asset bytes). */
export function buildActivisionBundle(): ProjectBundle {
  const project = createProject({
    id: 'activision-fan-site',
    name: 'Activision-style fan site',
    pages: [
      { id: HOME_ID, slug: '', navLabel: 'Home' },
      { id: GAMES_ID, slug: 'games', navLabel: 'Games' },
      { id: ABOUT_ID, slug: 'about', navLabel: 'About' },
    ],
  });
  project.settings = { ...project.settings, description: ACTIVISION_CONTENT.tagline };

  const assets: Record<string, Uint8Array> = {};
  for (const [path, meta] of Object.entries(ASSET_FILES)) {
    assets[path] = new Uint8Array(readFileSync(join(ASSET_DIR, meta.file)));
  }
  project.assets = Object.entries(ASSET_FILES).map(([path, meta]) => ({
    path,
    name: meta.name,
    mime: meta.mime,
    size: assets[path].length,
  }));

  const pages: ProjectBundle['pages'] = {
    [HOME_ID]: buildHomePage(),
    [GAMES_ID]: buildGamesPage(),
    [ABOUT_ID]: buildAboutPage(),
  };

  return { project, pages, assets };
}

/** Serialized project file tree, ready to ZIP and import through the Load button. */
export function activisionFileTree(): FileTree {
  return projectToFiles(buildActivisionBundle());
}
