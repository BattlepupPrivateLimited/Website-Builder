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
    hintString: 'block:Block,flex:Flex,grid:Grid,inline:Inline,inline-block:Inline Block,none:None',
    group: 'Layout',
    css: 'display',
  }),
  exportedProp({
    name: 'direction',
    label: 'Direction',
    type: 'enum',
    default: 'column',
    hint: PropertyHint.Enum,
    hintString: 'row:Row,column:Column',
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
      'flex-start:Start,center:Center,flex-end:End,space-between:Space Between,space-around:Space Around',
    group: 'Layout',
    css: 'justify-content',
  }),
  exportedProp({
    name: 'align',
    label: 'Align',
    type: 'enum',
    default: 'stretch',
    hint: PropertyHint.Enum,
    hintString: 'stretch:Stretch,flex-start:Start,center:Center,flex-end:End',
    group: 'Layout',
    css: 'align-items',
  }),
  exportedProp({
    name: 'gap',
    label: 'Gap',
    type: 'string',
    default: '0px',
    hint: PropertyHint.CssLength,
    group: 'Layout',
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
    hintString: 'nowrap:No Wrap,wrap:Wrap',
    group: 'Layout',
    css: 'flex-wrap',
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
    name: 'min-height',
    label: 'Min Height',
    type: 'string',
    default: '',
    hint: PropertyHint.CssLength,
    group: 'Size',
    css: 'min-height',
  }),
  exportedProp({
    name: 'flex-grow',
    label: 'Grow',
    type: 'number',
    default: 0,
    hint: PropertyHint.Range,
    hintString: '0,10,0.5',
    group: 'Size',
    css: 'flex-grow',
  }),
];

export const spacingProps: PropertyDef[] = [
  exportedProp({
    name: 'padding',
    label: 'Padding',
    type: 'string',
    default: '16px',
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

export const appearanceProps: PropertyDef[] = [
  exportedProp({
    name: 'background-color',
    label: 'Background',
    type: 'color',
    default: '#ffffff',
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
