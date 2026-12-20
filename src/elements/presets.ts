import { createNode, uid } from '../core/document';
import type { NodeAction, SceneNode } from '../core/types';

/**
 * Composite preset components (SPEC-0005 Req 14, M6 #43): Card, Hero,
 * Modal and a functional Carousel (SPEC-0006 M7.6: prev/next/dot actions
 * drive the Slides track transform in Preview and the exported runtime)
 * built from existing primitives as plain editable node groups.
 */

export const PRESET_KINDS = ['card', 'hero', 'modal', 'carousel'] as const;
export type PresetKind = (typeof PRESET_KINDS)[number];

export const PRESET_LABELS: Record<PresetKind, string> = {
  card: 'Card',
  hero: 'Hero',
  modal: 'Modal',
  carousel: 'Carousel',
};

function node(
  type: string,
  name: string,
  props: Record<string, string | number | boolean>,
  children: SceneNode[] = [],
  extra?: Partial<SceneNode>,
): SceneNode {
  const base = createNode(type, { name });
  return { ...base, ...extra, props: { ...base.props, ...props }, children };
}

function action(partial: Omit<NodeAction, 'id'>): NodeAction {
  return { id: uid(), ...partial };
}

function createCard(): SceneNode {
  return node(
    'article',
    'Card',
    {
      display: 'flex',
      direction: 'column',
      gap: '12px',
      padding: '20px',
      'background-color': '#ffffff',
      'border-radius': '16px',
      'border-width': '1px',
      'border-color': '#d8dce8',
    },
    [
      node('image', 'Card Image', { alt: 'Card image', width: '100%', height: '180px' }),
      node('heading', 'Card Title', { text: 'Card title' }),
      node('paragraph', 'Card Text', { text: 'A short supporting sentence for the card.' }),
      node('button', 'Card Button', { text: 'Learn more' }),
    ],
  );
}

function createHero(): SceneNode {
  return node(
    'section',
    'Hero',
    {
      display: 'flex',
      direction: 'column',
      gap: '20px',
      padding: '64px 32px',
      'background-color': '#f5f6fb',
    },
    [
      node('heading', 'Hero Heading', { text: 'A clear, confident headline', 'font-size': '56px' }),
      node('paragraph', 'Hero Text', {
        text: 'Support your headline with one friendly sentence about what this page offers.',
      }),
      node(
        'stack',
        'Hero Actions',
        { display: 'flex', direction: 'row', gap: '12px' },
        [
          node('button', 'Hero Primary', { text: 'Get started' }),
          node('button', 'Hero Secondary', { text: 'Learn more', 'background-color': '#ffffff', color: '#1b1e28' }),
        ],
      ),
    ],
  );
}

function createModal(): SceneNode {
  const panel = node(
    'stack',
    'Modal',
    {
      display: 'none',
      position: 'absolute',
      anchor: 'center',
      'offset-x': '0px',
      'offset-y': '0px',
      width: '420px',
      padding: '24px',
      gap: '16px',
      'background-color': '#ffffff',
      'border-radius': '16px',
      'border-width': '1px',
      'border-color': '#d8dce8',
    },
    [
      node('heading', 'Modal Title', { text: 'Modal title' }),
      node('paragraph', 'Modal Text', { text: 'This dialog opens and closes with its buttons.' }),
      node('button', 'Modal Close', { text: 'Close' }),
    ],
  );
  const closeButton = panel.children[2];
  closeButton.actions = [action({ trigger: 'click', kind: 'toggle', targetId: panel.id })];
  const openButton = node('button', 'Open Modal', { text: 'Open dialog' });
  openButton.actions = [action({ trigger: 'click', kind: 'toggle', targetId: panel.id })];
  return node(
    'stack',
    'Modal Preset',
    { display: 'flex', direction: 'column', gap: '12px', padding: '16px' },
    [openButton, panel],
  );
}

function createCarousel(): SceneNode {
  const slide = (title: string, text: string): SceneNode =>
    node(
      'stack',
      title,
      {
        display: 'flex',
        direction: 'column',
        gap: '12px',
        padding: '32px',
        'background-color': '#f5f6fb',
        'border-radius': '16px',
        width: '100%',
      },
      [node('heading', `${title} Heading`, { text: title }), node('paragraph', `${title} Text`, { text })],
    );
  const first = slide('Slide one', 'First slide of the carousel.');
  const second = slide('Slide two', 'Second slide of the carousel.');
  const third = slide('Slide three', 'Third slide of the carousel.');
  const track = node(
    'stack',
    'Slides',
    { display: 'flex', direction: 'row', gap: '16px', overflow: 'hidden', 'carousel-loop': true },
    [first, second, third],
  );
  const previous = node('button', 'Carousel Previous', { text: 'Previous' });
  previous.actions = [action({ trigger: 'click', kind: 'carousel-prev', targetId: track.id })];
  const next = node('button', 'Carousel Next', { text: 'Next' });
  next.actions = [action({ trigger: 'click', kind: 'carousel-next', targetId: track.id })];
  const dots = [first, second, third].map((_, index) => {
    const dot = node('button', `Carousel Dot ${index + 1}`, { text: String(index + 1), 'carousel-index': index });
    dot.actions = [
      action({ trigger: 'click', kind: 'carousel-go-to', targetId: track.id, index }),
    ];
    return dot;
  });
  return node(
    'stack',
    'Carousel',
    { display: 'flex', direction: 'column', gap: '12px', padding: '16px' },
    [
      track,
      node('stack', 'Carousel Controls', { display: 'flex', direction: 'row', gap: '8px' }, [
        previous,
        ...dots,
        next,
      ]),
    ],
  );
}

const CREATORS: Record<PresetKind, () => SceneNode> = {
  card: createCard,
  hero: createHero,
  modal: createModal,
  carousel: createCarousel,
};

/** Build a fresh preset subtree (new ids) ready to insert. */
export function createPreset(kind: PresetKind): SceneNode {
  return CREATORS[kind]();
}

export function isPresetKind(value: string): value is PresetKind {
  return (PRESET_KINDS as readonly string[]).includes(value);
}
