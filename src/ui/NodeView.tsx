import { createElement, type MouseEvent } from 'react';
import { resolveNodeDef } from '../core/registry';
import type { SceneNode } from '../core/types';
import { resolveAttributes, resolveContent, resolveStyle } from '../render/style';

interface NodeViewProps {
  node: SceneNode;
  selectedId: string | null;
  onSelect: (id: string) => void;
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
export function NodeView({ node, selectedId, onSelect }: NodeViewProps) {
  const def = resolveNodeDef(node.type);
  const style = toReactStyle(resolveStyle(def, node));
  const attributes = resolveAttributes(def, node);
  const content = resolveContent(def, node);

  const props: Record<string, unknown> = {
    ...attributes,
    style,
    'data-node-id': node.id,
    'data-node-type': node.type,
    className: node.id === selectedId ? 'scene-node is-selected' : 'scene-node',
    onClick: (event: MouseEvent) => {
      event.stopPropagation();
      onSelect(node.id);
    },
  };

  if (def.tag === 'button') props.type = 'button';
  if (def.tag === 'a') {
    props.href = attributes.href ?? '#';
    props.onClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      onSelect(node.id);
    };
  }

  const children = [
    ...(content ? [content] : []),
    ...node.children.map((child) => (
      <NodeView
        key={child.id}
        node={child}
        selectedId={selectedId}
        onSelect={onSelect}
      />
    )),
  ];

  if (VOID_TAGS.has(def.tag)) return createElement(def.tag, props);

  return createElement(def.tag, props, children.length > 0 ? children : undefined);
}
