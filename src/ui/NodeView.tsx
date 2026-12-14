import { createElement, type ChangeEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { normalizeAssetRef } from '../core/assets';
import type { DropZone } from '../core/document';
import { isPseudoType } from '../core/types';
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
  /** Preview mode (M6 #44): clicks/hover/submit fire actions instead of selecting. */
  previewMode?: boolean;
  onPreviewEvent?: (nodeId: string, trigger: 'click' | 'hover' | 'submit') => void;
  /** Canvas body-drag start (M6 #39/#41), suppressed in preview mode. */
  onNodePointerDown?: (nodeId: string, event: ReactPointerEvent) => void;
  /** Live drop indicator (M6 #39): model node id + zone. */
  dropTarget?: { id: string; zone: DropZone } | null;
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
export function NodeView({ node, selectedIds, onSelect, effectivePropsById, resolveSelectId, styleOverrides, assetUrlForPath, previewMode = false, onPreviewEvent, onNodePointerDown, dropTarget }: NodeViewProps) {
  // Pseudo nodes exist only as generated CSS (canvas <style> / exported
  // rules); they are edited via hierarchy/inspector, never rendered here.
  if (isPseudoType(node.type)) return null;
  // Editor visibility is canvas-only: hidden nodes stay in the model and
  // export, and Preview shows the real site.
  if (node.editor?.hidden && !previewMode) return null;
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

  const dropMatches =
    dropTarget !== null &&
    dropTarget !== undefined &&
    (dropTarget.id === node.id || dropTarget.id === selectId);
  const className = [
    'scene-node',
    !previewMode && (selectedIds.includes(node.id) || selectedIds.includes(selectId)) ? 'is-selected' : '',
    dropMatches ? `is-drop-${dropTarget.zone}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const firePreview = (event: { preventDefault(): void; stopPropagation(): void }, trigger: 'click' | 'hover' | 'submit') => {
    event.preventDefault();
    event.stopPropagation();
    onPreviewEvent?.(selectId, trigger);
  };

  const props: Record<string, unknown> = {
    ...reactAttributes,
    style,
    // Never let the browser's native drag (images/links) hijack canvas
    // body-drag or palette drop hit-testing (post-M6 owner report).
    draggable: false,
    'data-node-id': node.id,
    'data-node-type': node.type,
    'data-drop-zone': dropMatches ? dropTarget.zone : undefined,
    className,
    onClick: (event: MouseEvent) => {
      if (previewMode) {
        firePreview(event, 'click');
        return;
      }
      // Buttons keep their authored type for export, but never submit from the canvas.
      if (def.tag === 'button') event.preventDefault();
      event.stopPropagation();
      onSelect(selectId, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
    },
    onPointerDown: (event: ReactPointerEvent) => {
      if (previewMode) return;
      onNodePointerDown?.(selectId, event);
    },
  };

  if (!previewMode) {
    props.onMouseEnter = undefined;
  } else {
    props.onMouseEnter = (event: MouseEvent) => firePreview(event, 'hover');
  }
  if (def.tag === 'form') {
    props.onSubmit = (event: { preventDefault(): void; stopPropagation(): void }) => {
      event.preventDefault();
      event.stopPropagation();
      if (previewMode) onPreviewEvent?.(selectId, 'submit');
    };
  }

  if (def.tag === 'a') {
    // Use the sanitized href from the attribute pass above (review minor).
    props.href = typeof reactAttributes.href === 'string' ? reactAttributes.href : '#';
    props.onClick = (event: MouseEvent) => {
      if (previewMode) {
        firePreview(event, 'click');
        return;
      }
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
        previewMode={previewMode}
        onPreviewEvent={onPreviewEvent}
        onNodePointerDown={onNodePointerDown}
        dropTarget={dropTarget}
      />
    )),
  ];

  if (VOID_TAGS.has(def.tag)) return createElement(def.tag, props);

  return createElement(def.tag, props, children.length > 0 ? children : undefined);
}
