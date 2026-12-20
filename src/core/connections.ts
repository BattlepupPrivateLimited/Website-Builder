import type { NodeAction, SceneNode } from './types';

/**
 * Connections overview data (SPEC-0008 parity G4): every node action in a
 * tree flattened to source -> trigger/action -> target rows for the
 * Connections dialog. Pure derivation from the authored tree.
 */

export interface ConnectionRow {
  sourceId: string;
  sourceName: string;
  actionId: string;
  trigger: NodeAction['trigger'];
  kind: NodeAction['kind'];
  /** Human target: node name, clip name, page name/URL, or '—'. */
  targetLabel: string;
}

export function collectConnections(
  root: SceneNode,
  clips: readonly { id: string; name: string }[] = [],
  pageNames: ReadonlyMap<string, string> = new Map(),
): ConnectionRow[] {
  const byId = new Map<string, SceneNode>();
  const walkAll = (node: SceneNode): void => {
    byId.set(node.id, node);
    for (const child of node.children) walkAll(child);
    if (node.component?.slots) {
      for (const slotChildren of Object.values(node.component.slots)) slotChildren.forEach(walkAll);
    }
  };
  walkAll(root);

  const targetLabel = (action: NodeAction): string => {
    if (action.kind === 'navigate') {
      if (action.pageId) return pageNames.get(action.pageId) ?? action.pageId;
      return action.url ?? '—';
    }
    if (action.kind === 'play-animation') {
      return clips.find((clip) => clip.id === action.targetId)?.name ?? action.targetId ?? '—';
    }
    if (action.targetId) return byId.get(action.targetId)?.name ?? action.targetId;
    return '—';
  };

  const rows: ConnectionRow[] = [];
  const walk = (node: SceneNode): void => {
    for (const action of node.actions ?? []) {
      rows.push({
        sourceId: node.id,
        sourceName: node.name,
        actionId: action.id,
        trigger: action.trigger,
        kind: action.kind,
        targetLabel: targetLabel(action),
      });
    }
    for (const child of node.children) walk(child);
    if (node.component?.slots) {
      for (const slotChildren of Object.values(node.component.slots)) slotChildren.forEach(walk);
    }
  };
  walk(root);
  return rows;
}
