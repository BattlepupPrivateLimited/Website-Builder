import { createElement, type ChangeEvent, type MouseEvent } from 'react';
import { normalizeAssetRef } from '../core/assets';
import { resolveNodeDef } from '../core/registry';
import { sanitizeUrl, URL_ATTRIBUTE_NAMES } from '../core/urls';
import type { PropertyValue, SceneNode } from '../core/types';
import { booleanAttributeNames, resolveAttributes, resolveContent, resolveStyle } from '../render/style';

export interface SelectModifiers {
  toggle: boolean;
  range: boolean;
}

interface NodeViewProps {
  node: SceneNode;
  selectedIds: string[];
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  /** Breakpoint-effective props per node id; nodes absent from the map use base props. */
  effectivePropsById?: Map<string, Record<string, PropertyValue>>;
  /**
   * Map a rendered (possibly expanded-instance) node id to the real node id
   * selection should target (SPEC-0002 Q10: expanded content selects its
   * instance). Identity when omitted.
   */
  resolveSelectId?: (id: string) => string;
  /** Transient style overrides keyed by rendered node id (resize-drag preview). */
  styleOverrides?: Map<string, Record<string, string>>;
  /**
   * Resolve a local asset path (`assets/<file>`) to a canvas URL (object URL
   * over the imported bytes, M4 Q25). Unresolved paths render as authored.
   */
  assetUrlForPath?: (path: string) => string | undefined;
}

const VOID_TAGS = new Set(['img', 'input', 'br', 'hr', 'source']);

/** CSS declarations use kebab-case; React's style object wants camelCase. */
function toReactStyle(style: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(style).map(([name, value]) => {
      if (name.startsWith('--')) return [name, value];
      const camel = name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
      // React spells the -ms- vendor prefix lowercase (msTransform), others capitalized.
      const key = name.startsWith('-ms-') ? camel.charAt(0).toLowerCase() + camel.slice(1) : camel;
      return [key, value];
    }),
  );
}

/** Renders a scene node (and its children) as live DOM in the viewport. */
export function NodeView({ node, selectedIds, onSelect, effectivePropsById, resolveSelectId, styleOverrides, assetUrlForPath }: NodeViewProps) {
  const def = resolveNodeDef(node.type);
  const effectiveProps = effectivePropsById?.get(node.id) ?? node.props;
  const selectId = resolveSelectId ? resolveSelectId(node.id) : node.id;
  const style = toReactStyle({
    ...resolveStyle(def, node, effectiveProps),
    ...(styleOverrides?.get(node.id) ?? {}),
  });
  const attributes = resolveAttributes(def, node, effectiveProps);
  const content = resolveContent(def, node, effectiveProps);

  // Translate HTML attribute names/values to what React DOM expects.
  // Which attributes are boolean comes from the PropertyDef contract, not a name list.
  const booleanAttrs = booleanAttributeNames(def);
  const reactAttributes: Record<string, unknown> = {};
  // Object URLs resolve only for media elements — never iframes, whose
  // (same-origin blob) content could script against the editor (review fix).
  const isMediaTag = def.tag === 'img' || def.tag === 'video' || def.tag === 'audio';
  for (const [name, value] of Object.entries(attributes)) {
    if (booleanAttrs.has(name)) reactAttributes[name] = value === '';
    else if (name === 'for') reactAttributes.htmlFor = value;
    else if ((name === 'src' || name === 'poster') && assetUrlForPath && isMediaTag) {
      const assetPath = normalizeAssetRef(value);
      reactAttributes[name] =
        (assetPath ? assetUrlForPath(assetPath) : undefined) ??
        sanitizeUrl(value, { allowDataMedia: true }) ??
        '#';
    } else if (URL_ATTRIBUTE_NAMES.has(name)) {
      reactAttributes[name] = sanitizeUrl(value, { allowDataMedia: isMediaTag }) ?? '#';
    } else reactAttributes[name] = value;
  }
  if (def.tag === 'iframe' && !('sandbox' in reactAttributes)) reactAttributes.sandbox = '';
  // An option's selected state is expressed via the parent select's value in React.
  if (def.tag === 'option') delete reactAttributes.selected;

  const props: Record<string, unknown> = {
    ...reactAttributes,
    style,
    'data-node-id': node.id,
    'data-node-type': node.type,
    className:
      selectedIds.includes(node.id) || selectedIds.includes(selectId)
        ? 'scene-node is-selected'
        : 'scene-node',
    onClick: (event: MouseEvent) => {
      // Buttons keep their authored type for export, but never submit from the canvas.
      if (def.tag === 'button') event.preventDefault();
      event.stopPropagation();
      onSelect(selectId, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
    },
  };

  if (def.tag === 'a') {
    // Use the sanitized href from the attribute pass above (review minor).
    props.href = typeof reactAttributes.href === 'string' ? reactAttributes.href : '#';
    props.onClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      onSelect(selectId, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
    };
  }

  // The canvas is a selection surface, not a live form: text controls are
  // read-only here (quieting React's controlled-field warnings) and edited
  // through the inspector instead. A select has no read-only semantics, so
  // its value is controlled by the model and change attempts just re-select.
  if (def.tag === 'input' || def.tag === 'textarea') {
    props.readOnly = true;
  }
  if (def.tag === 'textarea') {
    // React wants textarea text via defaultValue, not children.
    if (content) props.defaultValue = content;
  }
  if (def.tag === 'select') {
    const selectedOption = node.children
      .map((child) => effectivePropsById?.get(child.id) ?? child.props)
      .find((childProps) => childProps.selected === true);
    if (selectedOption) props.value = String(selectedOption.value ?? '');
    props.onChange = (event: ChangeEvent<HTMLSelectElement>) => {
      event.preventDefault();
      event.stopPropagation();
      onSelect(selectId, { toggle: false, range: false });
    };
  }

  const children = [
    ...(content && def.tag !== 'textarea' ? [content] : []),
    ...node.children.map((child) => (
      <NodeView
        key={child.id}
        node={child}
        selectedIds={selectedIds}
        onSelect={onSelect}
        effectivePropsById={effectivePropsById}
        resolveSelectId={resolveSelectId}
        styleOverrides={styleOverrides}
        assetUrlForPath={assetUrlForPath}
      />
    )),
  ];

  if (VOID_TAGS.has(def.tag)) return createElement(def.tag, props);

  return createElement(def.tag, props, children.length > 0 ? children : undefined);
}
