import { createElement, type MouseEvent } from 'react';
import { resolveNodeDef } from '../core/registry';
import type { PropertyValue, SceneNode } from '../core/types';
import { resolveAttributes, resolveContent, resolveStyle } from '../render/style';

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
}

const VOID_TAGS = new Set(['img', 'input', 'br', 'hr', 'source']);

/** CSS declarations use kebab-case; React's style object wants camelCase. */
function toReactStyle(style: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(style).map(([name, value]) => [
      name.startsWith('--')
        ? name
        : name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()),
      value,
    ]),
  );
}

/** Renders a scene node (and its children) as live DOM in the viewport. */
export function NodeView({ node, selectedIds, onSelect, effectivePropsById }: NodeViewProps) {
  const def = resolveNodeDef(node.type);
  const effectiveProps = effectivePropsById?.get(node.id) ?? node.props;
  const style = toReactStyle(resolveStyle(def, node, effectiveProps));
  const attributes = resolveAttributes(def, node, effectiveProps);
  const content = resolveContent(def, node, effectiveProps);

  const props: Record<string, unknown> = {
    ...attributes,
    style,
    'data-node-id': node.id,
    'data-node-type': node.type,
    className: selectedIds.includes(node.id) ? 'scene-node is-selected' : 'scene-node',
    onClick: (event: MouseEvent) => {
      event.stopPropagation();
      onSelect(node.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
    },
  };

  if (def.tag === 'button') props.type = 'button';
  if (def.tag === 'a') {
    props.href = attributes.href ?? '#';
    props.onClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      onSelect(node.id, { toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });
    };
  }

  const children = [
    ...(content ? [content] : []),
    ...node.children.map((child) => (
      <NodeView
        key={child.id}
        node={child}
        selectedIds={selectedIds}
        onSelect={onSelect}
        effectivePropsById={effectivePropsById}
      />
    )),
  ];

  if (VOID_TAGS.has(def.tag)) return createElement(def.tag, props);

  return createElement(def.tag, props, children.length > 0 ? children : undefined);
}
