import {
  createElement,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { normalizeAssetRef } from '../core/assets';
import type { DropZone } from '../core/document';
import { isRadialContainer, radialChildDeclarations, radialInputFrom } from '../core/radial';
import { isPseudoType } from '../core/types';
import { resolveNodeDef } from '../core/registry';
import { sanitizeUrl, URL_ATTRIBUTE_NAMES } from '../core/urls';
import type { PropertyValue, SceneNode } from '../core/types';
import { booleanAttributeNames, resolveAttributes, resolveContent, resolveStyle } from '../render/style';
import { resolveViewportStyles, type ViewportSize } from './viewport-units';

export interface SelectModifiers {
  toggle: boolean;
  range: boolean;
}

interface NodeViewProps {
  node: SceneNode;
  selectedIds: string[];
  onSelect: (id: string, modifiers: SelectModifiers) => void;
  /**
   * This node's breakpoint-resolved props. Records are cached per node object
   * upstream, so unchanged nodes receive the same object and memo can bail out.
   */
  effectiveProps?: Record<string, PropertyValue>;
  /** Resolve a child's effective props; stable identity across renders. */
  effectivePropsFor?: (node: SceneNode) => Record<string, PropertyValue>;
  /** Size of the simulated viewport (breakpoint frame) for vh/vw resolution. */
  viewportSize?: ViewportSize;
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
  /** Preview: a typed page-destination link was clicked (SPEC-0006 R1). */
  onPreviewLinkPage?: (pageId: string, fragment: string) => void;
  /** Ring placement from a radial parent (SPEC-0008 A2), composed by index. */
  radialPlacement?: Record<string, string>;
  /** Canvas body-drag start (M6 #39/#41), suppressed in preview mode. */
  onNodePointerDown?: (nodeId: string, event: ReactPointerEvent) => void;
  /** Live drop indicator (M6 #39): model node id + zone. */
  dropTarget?: { id: string; zone: DropZone } | null;
  /** Commit inline text edits made by double-clicking a content node. */
  onContentChange?: (nodeId: string, property: string, value: string) => void;
  /** Focus an inspector field after double-clicking a node without text content (e.g. image src). */
  onRequestFieldEdit?: (nodeId: string, property: string) => void;
  /** Right-click quick actions (align/expand/arrange). */
  onNodeContextMenu?: (nodeId: string, x: number, y: number) => void;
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

/**
 * Renders a scene node (and its children) as live DOM in the viewport.
 * Memoized: a node edit only re-renders the edited path, because unchanged
 * nodes keep their object identity (document edits are structurally shared)
 * and their resolved props come from the per-node cache.
 */
export const NodeView = memo(function NodeView({ node, selectedIds, onSelect, effectiveProps: resolvedEffectiveProps, effectivePropsFor, viewportSize, resolveSelectId, styleOverrides, assetUrlForPath, previewMode = false, onPreviewEvent, onPreviewLinkPage, radialPlacement, onNodePointerDown, dropTarget, onContentChange, onRequestFieldEdit, onNodeContextMenu }: NodeViewProps) {
  {
    // TEMP instrumentation: count renders of the memoized tree.
    const w = window as unknown as {
      __nvRenders?: number;
      __nvPrev?: Record<string, Record<string, unknown>>;
      __nvDiff?: Record<string, number>;
    };
    w.__nvRenders = (w.__nvRenders ?? 0) + 1;
    if (node.id === 'big-5') {
      const frameKey = `${node.id}:${viewportSize?.width}`;
      const now = arguments[0] as Record<string, unknown>;
      const prev = w.__nvPrev?.[frameKey];
      if (prev) {
        const diff = (w.__nvDiff ??= {});
        const prevKeys = Object.keys(prev);
        const nowKeys = Object.keys(now);
        if (prevKeys.length !== nowKeys.length) {
          diff[`KEYCOUNT ${prevKeys.length}->${nowKeys.length} (${nowKeys.join(',')})`] =
            (diff[`KEYCOUNT ${prevKeys.length}->${nowKeys.length} (${nowKeys.join(',')})`] ?? 0) + 1;
        }
        for (const key of new Set([...prevKeys, ...nowKeys])) {
          if (prev[key] !== now[key]) diff[key] = (diff[key] ?? 0) + 1;
        }
      }
      w.__nvPrev = { ...(w.__nvPrev ?? {}), [frameKey]: now };
    }
  }
  const [editingContent, setEditingContent] = useState(false);
  const contentEditRef = useRef<HTMLElement | null>(null);
  const cancelContentEditRef = useRef(false);
  useEffect(() => {
    if (!editingContent) return;
    const element = contentEditRef.current;
    if (!element) return;
    element.focus();
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }, [editingContent]);

  // Hooks must run before the early returns below, even for pseudo/hidden
  // nodes (React compares hook counts between renders).
  const def = resolveNodeDef(node.type);
  const effectiveProps = resolvedEffectiveProps ?? node.props;
  // The canvas frame stands in for the browser viewport, so vh/vw resolve
  // against the frame instead of the editor window (export keeps real units).
  const resolvedStyle = useMemo(
    () => resolveViewportStyles(resolveStyle(def, node, effectiveProps), viewportSize),
    [def, node, effectiveProps, viewportSize],
  );

  // Pseudo nodes exist only as generated CSS (canvas <style> / exported
  // rules); they are edited via hierarchy/inspector, never rendered here.
  if (isPseudoType(node.type)) return null;
  // Editor visibility is canvas-only: hidden nodes stay in the model and
  // export, and Preview shows the real site.
  if (node.editor?.hidden && !previewMode) return null;
  const selectId = resolveSelectId ? resolveSelectId(node.id) : node.id;
  // In the editor, scroll/clip containers stay open so their content can be
  // selected and designed downwards. Preview keeps the authored overflow.
  const authoredOverflow = ['overflow', 'overflow-x', 'overflow-y'].some(
    (name) => resolvedStyle[name] !== undefined && resolvedStyle[name] !== 'visible',
  );
  const editOverflow: Record<string, string> =
    !previewMode && authoredOverflow
      ? { overflow: 'visible', 'overflow-x': 'visible', 'overflow-y': 'visible' }
      : {};
  const placedStyle = radialPlacement
    ? {
        ...resolvedStyle,
        ...radialPlacement,
        transform: radialPlacement.transform + (resolvedStyle.transform ? ` ${resolvedStyle.transform}` : ''),
      }
    : resolvedStyle;
  const style = toReactStyle({
    ...placedStyle,
    ...editOverflow,
    ...(styleOverrides?.get(node.id) ?? {}),
  });
  const attributes = resolveAttributes(def, node, effectiveProps);
  const content = resolveContent(def, node, effectiveProps);
  const contentProperty = def.properties.find((property) => property.content);
  // Prefer the human-facing attribute when a node has several (input value
  // before type, link href before target, image src before alt).
  const attrProperty =
    ['src', 'href', 'value', 'alt']
      .map((name) => def.properties.find((property) => property.attr === name))
      .find((property) => property !== undefined) ??
    def.properties.find((property) => property.attr);
  // Inline editing is for real, single-content nodes (not instances whose
  // expanded ids point elsewhere, void tags or form controls).
  const canInlineEdit =
    !previewMode &&
    contentProperty !== undefined &&
    selectId === node.id &&
    node.children.length === 0 &&
    !VOID_TAGS.has(def.tag) &&
    !['input', 'textarea', 'select', 'option'].includes(def.tag);
  // Nodes without text (image, link, media) jump to their first attribute
  // field in the inspector instead.
  const canRequestField =
    !previewMode && contentProperty === undefined && attrProperty !== undefined && selectId === node.id;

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
  // Carousel dot marker for Preview dot-sync (SPEC-0006 M7.6).
  if (typeof node.props['carousel-index'] === 'number') {
    reactAttributes['data-carousel-index'] = String(node.props['carousel-index']);
  }

  const dropMatches =
    dropTarget !== null &&
    dropTarget !== undefined &&
    (dropTarget.id === node.id || dropTarget.id === selectId);
  const className = [
    'scene-node',
    !previewMode && (selectedIds.includes(node.id) || selectedIds.includes(selectId)) ? 'is-selected' : '',
    !previewMode && authoredOverflow ? 'is-overflow-container' : '',
    !previewMode && effectiveProps['pointer-events'] === 'none' ? 'is-click-through' : '',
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
      if (previewMode || editingContent) return;
      onNodePointerDown?.(selectId, event);
    },
    onContextMenu: (event: MouseEvent) => {
      if (previewMode) return;
      event.preventDefault();
      event.stopPropagation();
      onNodeContextMenu?.(selectId, event.clientX, event.clientY);
    },
    ...(canInlineEdit || canRequestField
      ? {
          onDoubleClick: (event: MouseEvent) => {
            event.preventDefault();
            event.stopPropagation();
            if (canInlineEdit) setEditingContent(true);
            else if (attrProperty) onRequestFieldEdit?.(node.id, attrProperty.name);
          },
        }
      : {}),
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
        // Typed page destination (SPEC-0006 R1): switch pages like a
        // navigate action; actions on the same node already fired above.
        const effective = effectiveProps;
        const pageId = typeof effective['href-page-id'] === 'string' ? effective['href-page-id'] : '';
        const fragment = typeof effective['href-fragment'] === 'string' ? effective['href-fragment'] : '';
        if (pageId) onPreviewLinkPage?.(pageId, fragment);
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
      .map((child) => effectivePropsFor?.(child) ?? child.props)
      .find((childProps) => childProps.selected === true);
    if (selectedOption) props.value = String(selectedOption.value ?? '');
    props.onChange = (event: ChangeEvent<HTMLSelectElement>) => {
      event.preventDefault();
      event.stopPropagation();
      onSelect(selectId, { toggle: false, range: false });
    };
  }

  if (editingContent && canInlineEdit && contentProperty) {
    const original = String(content ?? '');
    props.contentEditable = true;
    props.suppressContentEditableWarning = true;
    props.ref = contentEditRef;
    props.onBlur = (event: ReactFocusEvent<HTMLElement>) => {
      const text = event.currentTarget.textContent ?? '';
      const cancelled = cancelContentEditRef.current;
      cancelContentEditRef.current = false;
      setEditingContent(false);
      if (cancelled) {
        // React compares against the old virtual children and would keep
        // the mutated DOM text; restore it explicitly.
        event.currentTarget.textContent = original;
        return;
      }
      if (text !== original) onContentChange?.(node.id, contentProperty.name, text);
    };
    props.onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
      // Keep global shortcuts (Delete, Ctrl+Z, ...) out of the edit session.
      event.stopPropagation();
      if (event.key === 'Escape') {
        cancelContentEditRef.current = true;
        event.currentTarget.blur();
      } else if (event.key === 'Enter' && contentProperty.type !== 'text') {
        event.preventDefault();
        event.currentTarget.blur();
      }
    };
  }

  const effectiveForSelf = effectiveProps;
  const radialInput = isRadialContainer(node, effectiveForSelf) ? radialInputFrom(effectiveForSelf) : null;
  const ringChildren = radialInput ? node.children.filter((child) => !isPseudoType(child.type)) : [];
  const children = [
    ...(content && def.tag !== 'textarea' ? [content] : []),
    ...node.children.map((child) => {
      const ringIndex = radialInput ? ringChildren.indexOf(child) : -1;
      return (
        <NodeView
          key={child.id}
          node={child}
          selectedIds={selectedIds}
          onSelect={onSelect}
          effectiveProps={effectivePropsFor?.(child)}
          effectivePropsFor={effectivePropsFor}
          viewportSize={viewportSize}
          resolveSelectId={resolveSelectId}
          styleOverrides={styleOverrides}
          assetUrlForPath={assetUrlForPath}
          previewMode={previewMode}
          onPreviewEvent={onPreviewEvent}
          onPreviewLinkPage={onPreviewLinkPage}
          radialPlacement={
            radialInput && ringIndex >= 0
              ? radialChildDeclarations(ringIndex, ringChildren.length, radialInput)
              : undefined
          }
          onNodePointerDown={onNodePointerDown}
          dropTarget={dropTarget}
          onContentChange={onContentChange}
          onRequestFieldEdit={onRequestFieldEdit}
          onNodeContextMenu={onNodeContextMenu}
        />
      );
    }),
  ];

  // The page root is the document body in export, but a nested <body> is
  // invalid inside the canvas, so the editor renders it as a plain div.
  const renderTag = def.tag === 'body' ? 'div' : def.tag;
  if (VOID_TAGS.has(renderTag)) return createElement(renderTag, props);

  return createElement(renderTag, props, children.length > 0 ? children : undefined);
});

