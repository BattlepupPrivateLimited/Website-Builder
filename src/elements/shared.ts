import { CUSTOM_CSS_PROPERTY, exportedProp } from '../core/properties';
import { INSPECTOR_USAGE, PropertyHint, PropertyUsage, type PropertyDef } from '../core/types';

/**
 * Reusable property bundles. Every bundle uses unique property names so
 * definitions can compose them freely.
 */

export const layoutProps: PropertyDef[] = [
  exportedProp({
    name: 'display',
    label: 'Display',
    type: 'enum',
    default: 'flex',
    hint: PropertyHint.Enum,
    hintString:
      'block:Block,inline:Inline,inline-block:Inline Block,flex:Flex,inline-flex:Inline Flex,grid:Grid,inline-grid:Inline Grid,radial:Radial,table:Table,table-row:Table Row,table-cell:Table Cell,table-header-group:Table Header Group,table-row-group:Table Row Group,none:None',
    group: 'Layout',
    css: 'display',
  }),
  exportedProp({
    name: 'direction',
    label: 'Direction',
    type: 'enum',
    default: 'column',
    hint: PropertyHint.Enum,
    hintString: 'row:Row,column:Column,row-reverse:Row Reverse,column-reverse:Column Reverse',
    group: 'Layout',
    css: 'flex-direction',
  }),
  exportedProp({
    name: 'justify',
    label: 'Justify',
    type: 'enum',
    default: 'flex-start',
    hint: PropertyHint.Enum,
    hintString:
      'flex-start:Start,center:Center,flex-end:End,space-between:Space Between,space-around:Space Around,space-evenly:Space Evenly',
    group: 'Layout',
    css: 'justify-content',
  }),
  exportedProp({
    name: 'align',
    label: 'Align',
    type: 'enum',
    default: 'stretch',
    hint: PropertyHint.Enum,
    hintString: 'stretch:Stretch,flex-start:Start,center:Center,flex-end:End,baseline:Baseline',
    group: 'Layout',
    css: 'align-items',
  }),
  exportedProp({
    name: 'gap',
    label: 'Gap',
    type: 'string',
    default: '0px',
    hint: PropertyHint.CssLength,
    group: 'Spacing',
    css: 'gap',
  }),
  // Godot-style container extras (SPEC-0002): HFlowContainer is a row Stack
  // with Wrap on; float/position were previously only reachable via
  // Advanced custom-css.
  exportedProp({
    name: 'flex-wrap',
    label: 'Wrap',
    type: 'enum',
    default: 'nowrap',
    hint: PropertyHint.Enum,
    hintString: 'nowrap:No Wrap,wrap:Wrap,wrap-reverse:Wrap Reverse',
    group: 'Layout',
    css: 'flex-wrap',
  }),
  exportedProp({
    name: 'align-content',
    label: 'Align Content',
    type: 'enum',
    default: 'normal',
    hint: PropertyHint.Enum,
    hintString:
      'normal:Normal,flex-start:Start,center:Center,flex-end:End,space-between:Space Between,space-around:Space Around,space-evenly:Space Evenly,stretch:Stretch',
    group: 'Layout',
    css: 'align-content',
  }),
  exportedProp({
    name: 'row-gap',
    label: 'Row Gap',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Spacing',
    css: 'row-gap',
  }),
  exportedProp({
    name: 'column-gap',
    label: 'Column Gap',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Spacing',
    css: 'column-gap',
  }),
  exportedProp({
    name: 'clear',
    label: 'Clear',
    type: 'enum',
    default: 'none',
    hint: PropertyHint.Enum,
    hintString: 'none:None,left:Left,right:Right,both:Both',
    group: 'Layout',
    css: 'clear',
  }),
  exportedProp({
    name: 'float',
    label: 'Float',
    type: 'enum',
    default: 'none',
    hint: PropertyHint.Enum,
    hintString: 'none:None,left:Left,right:Right',
    group: 'Layout',
    css: 'float',
  }),
  exportedProp({
    name: 'position',
    label: 'Position',
    type: 'enum',
    default: 'static',
    hint: PropertyHint.Enum,
    hintString: 'static:Static,relative:Relative,absolute:Absolute,sticky:Sticky',
    group: 'Layout',
    css: 'position',
  }),
];

export const sizeProps: PropertyDef[] = [
  exportedProp({
    name: 'width',
    label: 'Width',
    type: 'string',
    default: 'auto',
    hint: PropertyHint.CssLength,
    group: 'Size',
    css: 'width',
  }),
  exportedProp({
    name: 'height',
    label: 'Height',
    type: 'string',
    default: 'auto',
    hint: PropertyHint.CssLength,
    group: 'Size',
    css: 'height',
  }),
  exportedProp({
    name: 'min-width',
    label: 'Min Width',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Size',
    css: 'min-width',
  }),
  exportedProp({
    name: 'max-width',
    label: 'Max Width',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Size',
    css: 'max-width',
  }),
  exportedProp({
    name: 'min-height',
    label: 'Min Height',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Size',
    css: 'min-height',
  }),
  exportedProp({
    name: 'max-height',
    label: 'Max Height',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Size',
    css: 'max-height',
  }),
];

export const spacingProps: PropertyDef[] = [
  exportedProp({
    name: 'padding',
    label: 'Padding',
    type: 'string',
    default: '0px',
    hint: PropertyHint.CssLength,
    group: 'Spacing',
    css: 'padding',
  }),
  exportedProp({
    name: 'margin',
    label: 'Margin',
    type: 'string',
    default: '0px',
    hint: PropertyHint.CssLength,
    group: 'Spacing',
    css: 'margin',
  }),
];

/**
 * Universal layout surface (SPEC-0005 Req 20-22, M6 #40/#41): appended to
 * every built-in def at registration (names already present on a def win).
 * Inspector groups appear contextually by the node's/parent's display.
 */
export const flexItemProps: PropertyDef[] = [
  exportedProp({
    // Named "Expand" because that is the artist-facing intent: an element
    // that fills the free space along its parent's flex direction. The
    // stored name stays `flex-grow` for existing projects.
    name: 'flex-grow',
    label: 'Expand',
    type: 'number',
    default: 0,
    hint: PropertyHint.Range,
    hintString: '0,10,0.5',
    group: 'Flex Item',
    css: 'flex-grow',
    tooltip: 'Grow to fill available space along the parent flex direction (0 = stay at content size).',
  }),
  exportedProp({
    name: 'flex-shrink',
    label: 'Shrink',
    type: 'number',
    default: 1,
    hint: PropertyHint.Range,
    hintString: '0,10,0.5',
    group: 'Flex Item',
    css: 'flex-shrink',
  }),
  exportedProp({
    name: 'flex-basis',
    label: 'Basis',
    type: 'string',
    default: 'auto',
    hint: PropertyHint.CssLength,
    group: 'Flex Item',
    css: 'flex-basis',
  }),
  exportedProp({
    name: 'align-self',
    label: 'Align Self',
    type: 'enum',
    default: 'auto',
    hint: PropertyHint.Enum,
    hintString: 'auto:Auto,stretch:Stretch,flex-start:Start,center:Center,flex-end:End,baseline:Baseline',
    group: 'Flex Item',
    css: 'align-self',
  }),
  exportedProp({
    name: 'order',
    label: 'Order',
    type: 'number',
    default: 0,
    hint: PropertyHint.Range,
    hintString: '-10,10,1',
    group: 'Flex Item',
    css: 'order',
  }),
];

export const gridContainerProps: PropertyDef[] = [
  exportedProp({
    name: 'grid-template-columns',
    label: 'Template Columns',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Grid Container',
    css: 'grid-template-columns',
    tooltip: 'Freeform tracks, e.g. "1fr 2fr 120px".',
  }),
  exportedProp({
    name: 'grid-template-rows',
    label: 'Template Rows',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Grid Container',
    css: 'grid-template-rows',
    tooltip: 'Freeform tracks, e.g. "auto 1fr".',
  }),
  exportedProp({
    name: 'grid-auto-flow',
    label: 'Auto Flow',
    type: 'enum',
    default: 'row',
    hint: PropertyHint.Enum,
    hintString: 'row:Row,column:Column,row dense:Row Dense,column dense:Column Dense',
    group: 'Grid Container',
    css: 'grid-auto-flow',
  }),
  exportedProp({
    name: 'justify-items',
    label: 'Justify Items',
    type: 'enum',
    default: 'normal',
    hint: PropertyHint.Enum,
    hintString: 'normal:Normal,stretch:Stretch,start:Start,center:Center,end:End',
    group: 'Grid Container',
    css: 'justify-items',
  }),
];

export const gridItemProps: PropertyDef[] = [
  exportedProp({
    name: 'grid-column',
    label: 'Column',
    type: 'string',
    default: '',
    group: 'Grid Item',
    css: 'grid-column',
    tooltip: 'Line/span, e.g. "2 / span 2" or "1 / 3".',
  }),
  exportedProp({
    name: 'grid-row',
    label: 'Row',
    type: 'string',
    default: '',
    group: 'Grid Item',
    css: 'grid-row',
    tooltip: 'Line/span, e.g. "1 / span 2".',
  }),
  exportedProp({
    name: 'grid-column-start',
    label: 'Column Start',
    type: 'string',
    default: '',
    group: 'Grid Item',
    css: 'grid-column-start',
  }),
  exportedProp({
    name: 'grid-column-end',
    label: 'Column End',
    type: 'string',
    default: '',
    group: 'Grid Item',
    css: 'grid-column-end',
  }),
  exportedProp({
    name: 'grid-row-start',
    label: 'Row Start',
    type: 'string',
    default: '',
    group: 'Grid Item',
    css: 'grid-row-start',
  }),
  exportedProp({
    name: 'grid-row-end',
    label: 'Row End',
    type: 'string',
    default: '',
    group: 'Grid Item',
    css: 'grid-row-end',
  }),
  exportedProp({
    name: 'grid-area',
    label: 'Area',
    type: 'string',
    default: '',
    group: 'Grid Item',
    css: 'grid-area',
  }),
  exportedProp({
    name: 'justify-self',
    label: 'Justify Self',
    type: 'enum',
    default: 'auto',
    hint: PropertyHint.Enum,
    hintString: 'auto:Auto,stretch:Stretch,start:Start,center:Center,end:End',
    group: 'Grid Item',
    css: 'justify-self',
  }),
];

function perSideProps(kind: 'margin' | 'padding'): PropertyDef[] {
  const sides: [string, string][] = [
    ['top', 'Top'],
    ['right', 'Right'],
    ['bottom', 'Bottom'],
    ['left', 'Left'],
  ];
  return sides.map(([side, label]) =>
    exportedProp({
      name: `${kind}-${side}`,
      label: `${label}`,
      type: 'string',
      default: '',
      hint: PropertyHint.CssLength,
      group: 'Per-side spacing',
      css: `${kind}-${side}`,
      tooltip: `Overrides the ${kind} shorthand for this side only.`,
    }),
  );
}

export const boxPerSideProps: PropertyDef[] = [...perSideProps('margin'), ...perSideProps('padding')];

/**
 * Positioning system props (SPEC-0005 Req 23-28, M6 #41). `anchor` +
 * `offset-x/y` are consumed by `resolveStyle` (no direct `css` mapping):
 * a set anchor implies `position: absolute` (unless position is already
 * non-static) and writes the inset edges for the anchor point.
 */
export const positioningProps: PropertyDef[] = [
  exportedProp({
    name: 'anchor',
    label: 'Anchor',
    type: 'enum',
    default: '',
    hint: PropertyHint.Enum,
    hintString:
      ':None,top-left:Top Left,top-center:Top Center,top-right:Top Right,center-left:Middle Left,center:Center,center-right:Middle Right,bottom-left:Bottom Left,bottom-center:Bottom Center,bottom-right:Bottom Right,stretch:Stretch',
    group: 'Positioning',
    tooltip: '9-point anchor: choosing one positions the node absolutely and sets inset edges from the offsets.',
  }),
  exportedProp({
    name: 'offset-x',
    label: 'Offset X',
    type: 'string',
    default: '0px',
    hint: PropertyHint.CssLength,
    group: 'Positioning',
  }),
  exportedProp({
    name: 'offset-y',
    label: 'Offset Y',
    type: 'string',
    default: '0px',
    hint: PropertyHint.CssLength,
    group: 'Positioning',
  }),
  exportedProp({
    name: 'offset-left',
    label: 'Offset Left',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Positioning',
    tooltip: 'Overrides Offset X for the left edge when that edge is pinned by the anchor.',
  }),
  exportedProp({
    name: 'offset-right',
    label: 'Offset Right',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Positioning',
    tooltip: 'Overrides Offset X for the right edge when that edge is pinned by the anchor.',
  }),
  exportedProp({
    name: 'offset-top',
    label: 'Offset Top',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Positioning',
    tooltip: 'Overrides Offset Y for the top edge when that edge is pinned by the anchor.',
  }),
  exportedProp({
    name: 'offset-bottom',
    label: 'Offset Bottom',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Positioning',
    tooltip: 'Overrides Offset Y for the bottom edge when that edge is pinned by the anchor.',
  }),
  exportedProp({
    name: 'top',
    label: 'Top',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Positioning',
    css: 'top',
  }),
  exportedProp({
    name: 'right',
    label: 'Right',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Positioning',
    css: 'right',
  }),
  exportedProp({
    name: 'bottom',
    label: 'Bottom',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Positioning',
    css: 'bottom',
  }),
  exportedProp({
    name: 'left',
    label: 'Left',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Positioning',
    css: 'left',
  }),
  exportedProp({
    name: 'z-index',
    label: 'Stack Order (Z)',
    type: 'number',
    default: 0,
    hint: PropertyHint.Range,
    hintString: '-100,100,1',
    group: 'Positioning',
    css: 'z-index',
  }),
  exportedProp({
    name: 'overflow',
    label: 'Overflow',
    type: 'enum',
    default: 'visible',
    hint: PropertyHint.Enum,
    hintString: 'visible:Visible,hidden:Hidden,auto:Auto,scroll:Scroll',
    group: 'Positioning',
    css: 'overflow',
  }),
  exportedProp({
    name: 'overflow-x',
    label: 'Overflow X',
    type: 'enum',
    default: '',
    hint: PropertyHint.Enum,
    hintString: ':Inherit,visible:Visible,hidden:Hidden,auto:Auto,scroll:Scroll',
    group: 'Positioning',
    css: 'overflow-x',
  }),
  exportedProp({
    name: 'overflow-y',
    label: 'Overflow Y',
    type: 'enum',
    default: '',
    hint: PropertyHint.Enum,
    hintString: ':Inherit,visible:Visible,hidden:Hidden,auto:Auto,scroll:Scroll',
    group: 'Positioning',
    css: 'overflow-y',
  }),
  exportedProp({
    name: 'pointer-events',
    label: 'Pointer Events',
    type: 'enum',
    default: '',
    hint: PropertyHint.Enum,
    hintString: ':Auto (default),auto:Responds to clicks,none:Clicks pass through',
    group: 'Positioning',
    css: 'pointer-events',
    tooltip: 'Godot Mouse Filter: Pass/Ignore both export as click-through; children can opt back in.',
  }),
  exportedProp({
    name: 'tabindex',
    label: 'Tab Index',
    type: 'number',
    default: '',
    hint: PropertyHint.Range,
    hintString: '-1,10,1',
    group: 'Positioning',
    attr: 'tabindex',
    tooltip: '-1 removes from tab order. Positive values break reading order (WCAG) — prefer DOM order.',
  }),
];

/** Transform component fields (Req 28, present-only; composed in resolveStyle). */
export const transformProps: PropertyDef[] = [
  exportedProp({
    name: 'translate-x',
    label: 'Translate X',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Transform',
  }),
  exportedProp({
    name: 'translate-y',
    label: 'Translate Y',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Transform',
  }),
  exportedProp({
    name: 'rotate',
    label: 'Rotate',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    hintString: 'units:angle',
    group: 'Transform',
  }),
  exportedProp({
    name: 'scale',
    label: 'Scale',
    type: 'number',
    default: 1,
    hint: PropertyHint.Range,
    hintString: '0,4,0.05',
    group: 'Transform',
  }),
  exportedProp({
    name: 'skew-x',
    label: 'Skew X',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    hintString: 'units:angle',
    group: 'Transform',
  }),
  exportedProp({
    name: 'skew-y',
    label: 'Skew Y',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    hintString: 'units:angle',
    group: 'Transform',
  }),
  exportedProp({
    name: 'transform-origin',
    label: 'Origin',
    type: 'string',
    default: '',
    group: 'Transform',
    css: 'transform-origin',
    tooltip: 'e.g. "top left", "50% 50%".',
  }),
];

/** Every universal prop appended to defs that do not already declare it. */
export const universalProps: PropertyDef[] = [
  ...layoutProps,
  ...flexItemProps,
  ...sizeProps,
  ...gridContainerProps,
  ...gridItemProps,
  ...boxPerSideProps,
  ...positioningProps,
  ...transformProps,
  // Anchor target (SPEC-0006 R2): emitted as the HTML id when set; omitted
  // when empty so existing exports stay byte-identical. Defs that already
  // declare `id` (button/input/textarea/select) keep their own prop.
  exportedProp({
    name: 'id',
    label: 'HTML ID',
    type: 'string',
    default: '',
    group: 'Content',
    attr: 'id',
    tooltip: 'Anchor target emitted on this element, e.g. team. Link Fragment fields can point here.',
  }),
  // CMS field binding (M10): stored on the node, consumed by collection
  // template expansion at export (no attr/css of its own). Advanced-folded:
  // only meaningful on collection template pages.
  exportedProp({
    name: 'bind-field',
    label: 'Bind Field',
    type: 'string',
    default: '',
    hint: PropertyHint.NodeRef,
    group: 'Content',
    usage: INSPECTOR_USAGE | PropertyUsage.Advanced,
    tooltip: 'On a collection template page, replace this element’s text (or an image’s source) with the current collection item’s value for the chosen field.',
  }),
];

/**
 * Low-level CSS knobs demoted to the Advanced fold at registration (the
 * Godot-style control pivot, SPEC-0011): the inspector leads with the
 * artist-facing abstractions, and anything narrower stays one fold away
 * instead of filling the panel.
 */
export const LOW_LEVEL_PROPERTY_NAMES: ReadonlySet<string> = new Set([
  'flex-wrap',
  'align-content',
  'row-gap',
  'column-gap',
  'clear',
  'float',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'flex-shrink',
  'flex-basis',
  'order',
  'grid-template-columns',
  'grid-template-rows',
  'grid-auto-flow',
  'justify-items',
  'grid-column',
  'grid-row',
  'grid-column-start',
  'grid-column-end',
  'grid-row-start',
  'grid-row-end',
  'grid-area',
  'justify-self',
  'overflow-x',
  'overflow-y',
  'pointer-events',
  'tabindex',
  'transform-origin',
  'skew-x',
  'skew-y',
]);

/** Property names consumed directly by `resolveStyle` (no own css slot). */
export const STYLE_CONSUMED_PROPS: ReadonlySet<string> = new Set([
  'anchor',
  'offset-x',
  'offset-y',
  'offset-left',
  'offset-right',
  'offset-top',
  'offset-bottom',
  'translate-x',
  'translate-y',
  'rotate',
  'scale',
  'skew-x',
  'skew-y',
  'snippet-css',
  'mask-shape',
  'mask-points',
  'polygon-sides',
  'star-points',
  'star-inner',
  'shape-cx',
  'shape-cy',
  'shape-r',
]);

export const appearanceProps: PropertyDef[] = [
  exportedProp({
    name: 'background-color',
    label: 'Background',
    type: 'color',
    // Elements paint nothing by default: the page root owns the canvas
    // background, and an opaque white default turned every text node
    // (heading, paragraph, …) into a white box on dark themes.
    default: 'transparent',
    hint: PropertyHint.Color,
    group: 'Appearance',
    css: 'background-color',
  }),
  exportedProp({
    name: 'border-radius',
    label: 'Corner Radius',
    type: 'string',
    default: '0px',
    hint: PropertyHint.CssLength,
    group: 'Appearance',
    css: 'border-radius',
  }),
  exportedProp({
    name: 'border-width',
    label: 'Border Width',
    type: 'string',
    default: '0px',
    hint: PropertyHint.CssLength,
    group: 'Appearance',
    css: 'border-width',
  }),
  exportedProp({
    name: 'border-color',
    label: 'Border Color',
    type: 'color',
    default: '#d8dce8',
    hint: PropertyHint.Color,
    group: 'Appearance',
    css: 'border-color',
  }),
  exportedProp({
    name: 'border-style',
    label: 'Border Style',
    type: 'enum',
    default: 'solid',
    hint: PropertyHint.Enum,
    hintString: 'solid:Solid,dashed:Dashed,dotted:Dotted,none:None',
    group: 'Appearance',
    css: 'border-style',
  }),
  exportedProp({
    name: 'opacity',
    label: 'Opacity',
    type: 'number',
    default: 1,
    hint: PropertyHint.Range,
    hintString: '0,1,0.01',
    group: 'Appearance',
    css: 'opacity',
  }),
  exportedProp({
    name: 'mask-shape',
    label: 'Mask Shape',
    type: 'enum',
    default: '',
    hint: PropertyHint.Enum,
    hintString: ':None,circle:Circle,ellipse:Ellipse,rect:Rectangle,polygon:Polygon,star:Star',
    group: 'Appearance',
    tooltip: 'Clip this element to a shape (SVG mask). Use Points for polygon/star masks.',
  }),
  exportedProp({
    name: 'mask-points',
    label: 'Mask Points',
    type: 'number',
    default: 5,
    hint: PropertyHint.Range,
    hintString: '3,12,1',
    group: 'Appearance',
    tooltip: 'Sides (polygon) or points (star) for the mask shape.',
  }),
];

export const textProps: PropertyDef[] = [
  exportedProp({
    name: 'font-size',
    label: 'Font Size',
    type: 'string',
    default: '16px',
    hint: PropertyHint.CssLength,
    group: 'Typography',
    css: 'font-size',
  }),
  exportedProp({
    name: 'font-weight',
    label: 'Weight',
    type: 'enum',
    default: '400',
    hint: PropertyHint.Enum,
    hintString: '300:Light,400:Regular,500:Medium,600:Semibold,700:Bold,800:Extra Bold',
    group: 'Typography',
    css: 'font-weight',
  }),
  exportedProp({
    name: 'color',
    label: 'Text Color',
    type: 'color',
    default: '#1b1e28',
    hint: PropertyHint.Color,
    group: 'Typography',
    css: 'color',
  }),
  exportedProp({
    name: 'text-align',
    label: 'Alignment',
    type: 'enum',
    default: 'left',
    hint: PropertyHint.Enum,
    hintString: 'left:Left,center:Center,right:Right',
    group: 'Typography',
    css: 'text-align',
  }),
  exportedProp({
    name: 'line-height',
    label: 'Line Height',
    type: 'string',
    default: '1.5',
    hint: PropertyHint.CssLength,
    group: 'Typography',
    css: 'line-height',
  }),
];

/** String HTML-attribute property (name, placeholder, action, …). Empty values are omitted when rendering. */
export function stringAttrProp(
  name: string,
  label: string,
  options: { default?: string; hint?: PropertyHint; group?: string } = {},
): PropertyDef {
  return exportedProp({
    name,
    label,
    type: 'string',
    default: options.default ?? '',
    hint: options.hint,
    group: options.group ?? 'Content',
    attr: name,
  });
}

/**
 * Boolean HTML-attribute property (required, controls, checked, …).
 * Renderers omit it when false and emit the bare attribute when true.
 */
export function booleanAttrProp(name: string, label: string, group = 'Content'): PropertyDef {
  return exportedProp({
    name,
    label,
    type: 'boolean',
    default: false,
    group,
    attr: name,
  });
}

/**
 * Raw-CSS escape hatch appended to every built-in def at registration.
 * Advanced-flagged, so the inspector folds it into the collapsed Advanced group.
 */
export const advancedCssProp: PropertyDef = exportedProp({
  name: CUSTOM_CSS_PROPERTY,
  label: 'Custom CSS',
  type: 'text',
  default: '',
  hint: PropertyHint.Multiline,
  group: 'Advanced',
  usage: INSPECTOR_USAGE | PropertyUsage.Advanced,
  tooltip: 'Raw CSS declarations applied after the properties above, e.g. "color: red; margin-top: 4px".',
});

/** Text content property shared by text-like nodes. */
export function textContentProp(
  label = 'Text',
  defaultValue = '',
  multiline = false,
): PropertyDef {
  return exportedProp({
    name: 'text',
    label,
    type: multiline ? 'text' : 'string',
    default: defaultValue,
    hint: multiline ? PropertyHint.Multiline : undefined,
    group: 'Content',
    content: true,
  });
}
