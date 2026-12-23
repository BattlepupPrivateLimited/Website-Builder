import { resolveEffectiveProps } from './breakpoints';
import { cloneWithNewIds, uid, updateNode } from './document';
import {
  PSEUDO_AFTER_TYPE,
  PSEUDO_BEFORE_TYPE,
  type Breakpoint,
  type ComponentDef,
  type ComponentInstance,
  type ComponentSlotDef,
  type NodeAction,
  type ProjectFile,
  type PropertyValue,
  type SceneNode,
} from './types';

/**
 * Components with slots and overrides (SPEC-0001 req 6, DATA_MODEL).
 *
 * Definitions are project-level data (`ProjectFile.components`, plus a
 * portable standalone file via `serializeComponentFile` for reuse across
 * projects). An instance is a node with `component` set: it stores only the
 * definition id, exposed-property overrides and slot children, so editing a
 * definition updates every linked instance on re-expansion.
 *
 * Exposed properties apply to the definition root node. Slot placeholders in
 * a definition root are nodes of type `component-slot` whose `slot` prop
 * names the slot; instance children replace them (an explicitly empty slot
 * clears the default), or their own children are the default content when
 * the instance supplies nothing. Declared slots must match the placeholders
 * (`assertSlotContract`). The `setInstance*` setters take no definition, so
 * exposed/slot validation for them happens at expansion time; direct
 * `children` on an instance are rejected at expansion rather than dropped.
 */

export const COMPONENT_TYPE = 'component';
export const COMPONENT_SLOT_TYPE = 'component-slot';

/**
 * Deep exposed-property paths (SPEC-0006 R21). A legacy key with no dot is a
 * property on the definition root. A deep key is `root.<nodeId>.….<property>`
 * where each node id is a definition-tree id (stable across renames; a
 * reparent changes the path). The format is a commitment: ids never change,
 * and paths are stored verbatim in `ComponentDef.exposedProps` and
 * `ComponentInstance.overrides`.
 */
export interface ExposedPath {
  /** Definition node ids from the root's child down to the target node. */
  nodeIds: string[];
  /** PropertyDef name on the target node. */
  property: string;
}

export function exposedPathKey(nodeIds: readonly string[], property: string): string {
  return ['root', ...nodeIds, property].join('.');
}

/** Decode a deep path key; null for legacy (root) and scoped keys. */
export function parseExposedPath(key: string): ExposedPath | null {
  if (!key.includes('.')) return null;
  const parts = key.split('.');
  if (parts[0] !== 'root' || parts.length < 3) return null;
  const property = parts[parts.length - 1];
  const nodeIds = parts.slice(1, -1);
  if (!property || nodeIds.some((id) => id === '')) return null;
  return { nodeIds, property };
}

/** Follow a definition id path from a root (id-only; ignores props). */
export function resolveExposedNode(root: SceneNode, nodeIds: readonly string[]): SceneNode | undefined {
  let node: SceneNode | undefined = root;
  for (const id of nodeIds) {
    node = node?.children.find((child) => child.id === id);
    if (!node) return undefined;
  }
  return node;
}

/**
 * The id an expanded definition node carries inside an instance: expansion
 * remints definition ids as `<id>__<instanceId>` (same scheme as cloneNode).
 */
function expandedId(defId: string, instanceId: string): string {
  return `${defId}__${instanceId}`;
}

/** Find an expanded definition node by its id path, tolerating unsuffixed ids. */
function resolveExpandedNode(
  root: SceneNode,
  nodeIds: readonly string[],
  instanceId: string,
): SceneNode | undefined {
  let node: SceneNode | undefined = root;
  for (const id of nodeIds) {
    if (!node) return undefined;
    const wanted = expandedId(id, instanceId);
    node = node.children.find((child) => child.id === wanted || child.id === id);
  }
  return node;
}

function cloneValue(value: PropertyValue): PropertyValue {
  return typeof value === 'object' ? { ...value } : value;
}

function cloneProps(props: Record<string, PropertyValue>): Record<string, PropertyValue> {
  return Object.fromEntries(Object.entries(props).map(([key, value]) => [key, cloneValue(value)]));
}

/**
 * Deep-clone a node. With `idSuffix`, definition-origin ids are reminted as
 * `<id>__<suffix>` so expanding several instances of one definition yields
 * unique ids (render/export output assumes page-wide uniqueness).
 */
function cloneNode(node: SceneNode, idSuffix?: string): SceneNode {
  const clone: SceneNode = {
    ...node,
    id: idSuffix ? `${node.id}__${idSuffix}` : node.id,
    props: cloneProps(node.props),
    children: node.children.map((child) => cloneNode(child, idSuffix)),
  };
  if (node.overrides) {
    clone.overrides = Object.fromEntries(
      Object.entries(node.overrides).map(([bp, values]) => [bp, cloneProps(values)]),
    );
  }
  if (node.stateProps) {
    clone.stateProps = Object.fromEntries(
      Object.entries(node.stateProps).map(([state, values]) => [state, cloneProps(values ?? {})]),
    );
  }
  if (node.actions) {
    clone.actions = node.actions.map((action) => ({ ...action }));
  }
  if (node.component) {
    clone.component = { ...node.component };
    if (node.component.overrides) clone.component.overrides = cloneProps(node.component.overrides);
    if (node.component.actionOverrides) {
      clone.component.actionOverrides = node.component.actionOverrides.map((a) => ({ ...a }));
    }
    if (node.component.slots) {
      clone.component.slots = Object.fromEntries(
        Object.entries(node.component.slots).map(([name, children]) => [
          name,
          children.map((child) => cloneNode(child)),
        ]),
      );
    }
  }
  if (node.editor) clone.editor = { ...node.editor };
  return clone;
}

function slotNameOf(node: SceneNode): string | null {
  if (node.type !== COMPONENT_SLOT_TYPE) return null;
  const name = node.props.slot;
  return typeof name === 'string' && name !== '' ? name : null;
}

/** Slot placeholder names in a definition root, in tree order. */
export function collectSlotNames(root: SceneNode): string[] {
  const names: string[] = [];
  const walk = (node: SceneNode): void => {
    const name = slotNameOf(node);
    if (name) names.push(name);
    for (const child of node.children) walk(child);
  };
  walk(root);
  return names;
}

/** Declared slots must match the placeholders in the definition root exactly. */
export function assertSlotContract(def: ComponentDef): void {
  const declared = def.slots.map((slot) => slot.name);
  const placeholders = collectSlotNames(def.root);
  const seen = new Set<string>();
  for (const name of placeholders) {
    if (seen.has(name)) {
      throw new Error(`Component "${def.id}" has a duplicate slot placeholder: ${name}`);
    }
    seen.add(name);
    if (!declared.includes(name)) {
      throw new Error(`Component "${def.id}" placeholder slot "${name}" is not declared in its slots.`);
    }
  }
  for (const name of declared) {
    if (!seen.has(name)) {
      throw new Error(`Component "${def.id}" declares slot "${name}" but its root has no placeholder for it.`);
    }
  }
}

export function createComponentDef(options: {
  id?: string;
  name: string;
  description?: string;
  root: SceneNode;
  exposedProps?: string[];
  slots?: ComponentSlotDef[];
}): ComponentDef {
  if (!options.name.trim()) throw new Error('Component name must not be empty.');
  const slots = (options.slots ?? []).map((slot) => {
    if (!slot.name.trim()) throw new Error('Slot name must not be empty.');
    if (!slot.label.trim()) throw new Error(`Slot "${slot.name}" must have a label.`);
    return { ...slot };
  });
  const seen = new Set<string>();
  for (const slot of slots) {
    if (seen.has(slot.name)) throw new Error(`duplicate slot name: ${slot.name}`);
    seen.add(slot.name);
  }
  const exposedProps = [...(options.exposedProps ?? [])];
  const seenProps = new Set<string>();
  for (const prop of exposedProps) {
    if (!prop.trim()) throw new Error('Exposed property names must not be empty.');
    if (seenProps.has(prop)) throw new Error(`duplicate exposed property: ${prop}`);
    seenProps.add(prop);
  }
  const def: ComponentDef = {
    id: options.id ?? uid(),
    name: options.name,
    root: cloneNode(options.root),
    exposedProps,
    slots,
  };
  if (options.description !== undefined) def.description = options.description;
  assertSlotContract(def);
  return def;
}

function assertExposed(def: ComponentDef, overrides: Record<string, PropertyValue>): void {
  for (const key of Object.keys(overrides)) {
    if (!def.exposedProps.includes(key)) {
      throw new Error(`Property "${key}" is not exposed by component "${def.id}".`);
    }
  }
}

export function createInstance(
  def: ComponentDef,
  options: {
    id?: string;
    name?: string;
    overrides?: Record<string, PropertyValue>;
    slots?: Record<string, SceneNode[]>;
    allowChildren?: boolean;
  } = {},
): SceneNode {
  if (options.overrides) assertExposed(def, options.overrides);
  if (options.slots) {
    for (const name of Object.keys(options.slots)) {
      if (!def.slots.some((slot) => slot.name === name)) {
        throw new Error(`unknown slot "${name}" for component "${def.id}".`);
      }
    }
  }
  const component: SceneNode['component'] = { componentId: def.id };
  if (options.allowChildren) component.allowChildren = true;
  if (options.overrides && Object.keys(options.overrides).length > 0) {
    component.overrides = cloneProps(options.overrides);
  }
  if (options.slots && Object.keys(options.slots).length > 0) {
    component.slots = Object.fromEntries(
      Object.entries(options.slots).map(([name, children]) => [name, [...children]]),
    );
  }
  return {
    id: options.id ?? uid(),
    type: COMPONENT_TYPE,
    name: options.name ?? def.name,
    props: {},
    children: [],
    component,
  };
}

function requireInstance(node: SceneNode): NonNullable<SceneNode['component']> {
  if (!node.component) throw new Error(`Node ${node.id} is not a component instance.`);
  return node.component;
}

/** Set one exposed-property override on an instance. Immutable. */
export function setInstanceOverride(
  instance: SceneNode,
  property: string,
  value: PropertyValue,
): SceneNode {
  const component = requireInstance(instance);
  return {
    ...instance,
    component: { ...component, overrides: { ...component.overrides, [property]: value } },
  };
}

/** Replace the children supplied for one slot. Immutable. */
export function setInstanceSlot(
  instance: SceneNode,
  slotName: string,
  children: SceneNode[],
): SceneNode {
  const component = requireInstance(instance);
  return {
    ...instance,
    component: { ...component, slots: { ...component.slots, [slotName]: [...children] } },
  };
}

export function findComponentDef(
  project: ProjectFile,
  componentId: string,
): ComponentDef | undefined {
  return project.components.find((def) => def.id === componentId);
}

/** Add a definition to a project (e.g. imported from another project). */
export function addComponentDef(project: ProjectFile, def: ComponentDef): ProjectFile {
  if (findComponentDef(project, def.id)) {
    throw new Error(`Component "${def.id}" already exists in this project.`);
  }
  return { ...project, components: [...project.components, def] };
}

/**
 * Declared slots derived from a root's placeholders (SPEC-0002 subscene
 * editing): placeholder names in tree order, deduplicated; labels from
 * `existing` are preserved where the name still exists.
 */
export function slotsFromRoot(
  root: SceneNode,
  existing: readonly ComponentSlotDef[] = [],
): ComponentSlotDef[] {
  const labels = new Map(existing.map((slot) => [slot.name, slot.label]));
  const seen = new Set<string>();
  const slots: ComponentSlotDef[] = [];
  for (const name of collectSlotNames(root)) {
    if (seen.has(name)) continue;
    seen.add(name);
    slots.push({ name, label: labels.get(name) ?? name });
  }
  return slots;
}

/** Return a copy of the definition with slots synced to its root placeholders. */
export function syncSlotsFromRoot(def: ComponentDef): ComponentDef {
  const slots = slotsFromRoot(def.root, def.slots);
  const unchanged =
    slots.length === def.slots.length &&
    slots.every((slot, i) => slot.name === def.slots[i].name && slot.label === def.slots[i].label);
  return unchanged ? def : { ...def, slots };
}

/**
 * Capture a page node as a component definition (SPEC-0002): the node's
 * subtree becomes the definition root; slots auto-declare from any
 * component-slot placeholders inside it.
 */
export function createComponentDefFromNode(
  node: SceneNode,
  options: { name?: string; exposedProps?: string[] } = {},
): ComponentDef {
  return createComponentDef({
    name: options.name?.trim() ? options.name : node.name,
    root: node,
    exposedProps: options.exposedProps ?? [],
    slots: slotsFromRoot(node),
  });
}

/**
 * Detach an instance into a plain node tree (SPEC-0002 escape hatch):
 * expanded content with fresh ids, keeping the instance's id and name so
 * selection continuity is preserved.
 */
export function detachInstance(instance: SceneNode, def: ComponentDef): SceneNode {
  const expanded = cloneWithNewIds(expandComponentInstance(instance, def));
  return { ...expanded, id: instance.id, name: instance.name };
}

/** Every instance node of one component in a tree (slot children included). */
export function findInstances(root: SceneNode, componentId: string): SceneNode[] {
  const found: SceneNode[] = [];
  const walk = (node: SceneNode): void => {
    if (node.component?.componentId === componentId) found.push(node);
    for (const child of node.children) walk(child);
    if (node.component?.slots) {
      for (const slotChildren of Object.values(node.component.slots)) {
        for (const child of slotChildren) walk(child);
      }
    }
  };
  walk(root);
  return found;
}

/**
 * Remove one exposed-property override from every instance of a component
 * (SPEC-0002: un-exposing a prop strips its overrides so expansion can
 * never reference a prop the definition no longer exposes).
 */
export function removeInstanceOverrides(
  root: SceneNode,
  componentId: string,
  property: string,
): SceneNode {
  let changed = false;
  const walk = (node: SceneNode): SceneNode => {
    let next = node;
    if (
      node.component?.componentId === componentId &&
      node.component.overrides &&
      Object.hasOwn(node.component.overrides, property)
    ) {
      const overrides = { ...node.component.overrides };
      delete overrides[property];
      next = {
        ...next,
        component: {
          ...node.component,
          overrides: Object.keys(overrides).length > 0 ? overrides : undefined,
        },
      };
      changed = true;
    }
    if (
      property === 'actions' &&
      node.component?.componentId === componentId &&
      node.component.actionOverrides
    ) {
      const component: ComponentInstance = { ...next.component! };
      delete component.actionOverrides;
      next = { ...next, component };
      changed = true;
    }
    const children = next.children.map(walk);
    if (children.some((child, i) => child !== next.children[i])) {
      next = { ...next, children };
      changed = true;
    }
    if (next.component?.slots) {
      const slots: Record<string, SceneNode[]> = {};
      let slotsChanged = false;
      for (const [name, slotChildren] of Object.entries(next.component.slots)) {
        slots[name] = slotChildren.map(walk);
        if (slots[name].some((child, i) => child !== slotChildren[i])) slotsChanged = true;
      }
      if (slotsChanged) {
        next = { ...next, component: { ...next.component, slots } };
        changed = true;
      }
    }
    return next;
  };
  const next = walk(root);
  return changed ? next : root;
}

/** Set (or clear) the exposed-actions override on an instance. Immutable. */
export function setInstanceActions(instance: SceneNode, actions: NodeAction[] | undefined): SceneNode {
  const component = requireInstance(instance);
  const next = { ...component };
  if (actions && actions.length > 0) next.actionOverrides = actions.map((a) => ({ ...a }));
  else delete next.actionOverrides;
  return { ...instance, component: next };
}

/**
 * Exposed state/pseudo override keys (SPEC-0005 Req 31, M6 #42):
 * `state:<hover|focus|active>:<prop>` styles the instance root's state
 * layer; `pseudo:<before|after>:<prop>` styles the root's pseudo node.
 * Returns the decoded key, or null for ordinary prop keys.
 */
export function decodeScopedOverrideKey(
  key: string,
): { scope: 'state' | 'pseudo'; state?: string; pseudo?: 'before' | 'after'; property: string } | null {
  const stateMatch = key.match(/^state:(hover|focus|active):(.+)$/);
  if (stateMatch) return { scope: 'state', state: stateMatch[1], property: stateMatch[2] };
  const pseudoMatch = key.match(/^pseudo:(before|after):(.+)$/);
  if (pseudoMatch) return { scope: 'pseudo', pseudo: pseudoMatch[1] as 'before' | 'after', property: pseudoMatch[2] };
  return null;
}

/** Insert or replace a definition by id. Instances stay linked by id. */
export function upsertComponentDef(project: ProjectFile, def: ComponentDef): ProjectFile {
  const exists = project.components.some((d) => d.id === def.id);
  return {
    ...project,
    components: exists
      ? project.components.map((d) => (d.id === def.id ? def : d))
      : [...project.components, def],
  };
}

function expandChildren(
  children: SceneNode[],
  instance: SceneNode,
  defs: Map<string, ComponentDef>,
  expanding: ReadonlySet<string>,
  breakpoints?: readonly Breakpoint[],
  targetId?: string | null,
): SceneNode[] {
  const out: SceneNode[] = [];
  for (const child of children) {
    if (child.component) {
      out.push(expandComponentInstanceInternal(child, defs, expanding, breakpoints, targetId));
      continue;
    }
    const slotName = slotNameOf(child);
    if (slotName) {
      const supplied = instance.component?.slots?.[slotName];
      if (supplied !== undefined) {
        // Instance-supplied content is finite page data: an instance of the same
        // component nested through a slot is not a cycle, so reset the set.
        // An explicitly empty array clears the placeholder's default content.
        const cloned = supplied.map((n) => cloneNode(n));
        out.push(...expandChildren(cloned, instance, defs, new Set(), breakpoints, targetId));
      } else {
        // Default content is definition data (already reminted with the root
        // clone); keep the expanding set so self-references still throw.
        out.push(...expandChildren(child.children, instance, defs, expanding, breakpoints, targetId));
      }
    } else {
      out.push({
        ...child,
        children: expandChildren(child.children, instance, defs, expanding, breakpoints, targetId),
      });
    }
  }
  return out;
}

function expandComponentInstanceInternal(
  instance: SceneNode,
  defs: Map<string, ComponentDef>,
  expanding: ReadonlySet<string>,
  breakpoints?: readonly Breakpoint[],
  targetId?: string | null,
): SceneNode {
  const componentId = instance.component?.componentId;
  if (!componentId) throw new Error(`Node ${instance.id} is not a component instance.`);
  const def = defs.get(componentId);
  if (!def) throw new Error(`unknown component: ${componentId}`);
  if (expanding.has(componentId)) {
    throw new Error(`Component expansion cycle detected involving "${componentId}".`);
  }
  assertExposed(def, instance.component?.overrides ?? {});
  if (instance.component?.actionOverrides && !def.exposedProps.includes('actions')) {
    throw new Error(`Actions are not exposed by component "${def.id}".`);
  }
  for (const slotName of Object.keys(instance.component?.slots ?? {})) {
    if (!def.slots.some((slot) => slot.name === slotName)) {
      throw new Error(`unknown slot "${slotName}" for component "${def.id}" (supplied content would be dropped).`);
    }
  }
  if (instance.children.length > 0 && !instance.component?.allowChildren) {
    throw new Error(
      `Component instance ${instance.id} has direct children; supply content through named slots instead.`,
    );
  }

  const nextExpanding = new Set(expanding).add(componentId);
  let tree = cloneNode(def.root, instance.id);

  // Base exposed overrides, then instance-node breakpoint overrides (exposed only).
  const applied: Record<string, PropertyValue> = { ...(instance.component?.overrides ?? {}) };
  if (breakpoints) {
    const effective = resolveEffectiveProps(instance, breakpoints, targetId ?? null);
    for (const key of def.exposedProps) {
      if (Object.hasOwn(effective, key)) applied[key] = effective[key];
    }
  } else {
    for (const key of Object.keys(instance.props)) {
      if (def.exposedProps.includes(key)) applied[key] = instance.props[key];
    }
  }
  if (slotNameOf(tree)) {
    const expanded = expandChildren([tree], instance, defs, nextExpanding, breakpoints, targetId);
    if (expanded.length !== 1) {
      throw new Error(`Component "${componentId}" root slot must expand to exactly one node.`);
    }
    tree = expanded[0];
  } else {
    tree = {
      ...tree,
      children: expandChildren(tree.children, instance, defs, nextExpanding, breakpoints, targetId),
    };
  }
  // "Allow added children" (SPEC-0006 R21): instance-owned children append
  // to the expanded root instead of being rejected. Cloned so page data never
  // aliases the instance tree.
  if (instance.children.length > 0) {
    tree = { ...tree, children: [...tree.children, ...instance.children.map((child) => cloneNode(child))] };
  }
  // Apply after slot replacement so overrides on a root-slot definition are not lost.
  const plain: Record<string, PropertyValue> = {};
  const scoped: [string, PropertyValue][] = [];
  // Deep paths grouped by their id path, applied to the target node below.
  const deep = new Map<string, Record<string, PropertyValue>>();
  for (const [key, value] of Object.entries(applied)) {
    const path = parseExposedPath(key);
    if (path) {
      const groupKey = path.nodeIds.join('.');
      deep.set(groupKey, { ...(deep.get(groupKey) ?? {}), [path.property]: value });
    } else if (decodeScopedOverrideKey(key) || key === 'actions') scoped.push([key, value]);
    else plain[key] = value;
  }
  let result: SceneNode = { ...tree, props: { ...tree.props, ...plain } };
  for (const [key, value] of scoped) {
    const decoded = decodeScopedOverrideKey(key);
    if (!decoded) continue; // 'actions' scalar entries are ignored; list overrides below
    if (decoded.scope === 'state' && decoded.state) {
      const stateProps = {
        ...result.stateProps,
        [decoded.state]: { ...(result.stateProps?.[decoded.state as keyof NonNullable<SceneNode['stateProps']>] ?? {}), [decoded.property]: value },
      };
      result = { ...result, stateProps };
    } else if (decoded.scope === 'pseudo' && decoded.pseudo) {
      const pseudoType = decoded.pseudo === 'before' ? PSEUDO_BEFORE_TYPE : PSEUDO_AFTER_TYPE;
      const pseudoIndex = result.children.findIndex((child) => child.type === pseudoType);
      if (pseudoIndex >= 0) {
        const children = [...result.children];
        children[pseudoIndex] = {
          ...children[pseudoIndex],
          props: { ...children[pseudoIndex].props, [decoded.property]: value },
        };
        result = { ...result, children };
      }
    }
  }
  // Deep exposed paths (SPEC-0006 R21): apply each group to its target node.
  // A path that no longer resolves (node reparented/removed in the subscene)
  // is skipped rather than breaking the instance; the override stays stored.
  for (const [groupKey, props] of deep) {
    const target = resolveExpandedNode(result, groupKey === '' ? [] : groupKey.split('.'), instance.id);
    if (!target) continue;
    result = updateNode(result, target.id, (node) => ({
      ...node,
      props: { ...node.props, ...props },
    }));
  }
  // Exposed actions (Req 31): `actions` in exposedProps + instance list override.
  if (def.exposedProps.includes('actions') && instance.component?.actionOverrides) {
    result = { ...result, actions: instance.component.actionOverrides.map((a) => ({ ...a })) };
  }
  // Remap action targets from definition ids to expanded (suffixed) ids so
  // the export runtime can address the rendered nodes.
  const remapTargets = (node: SceneNode): void => {
    if (node.actions) {
      for (const action of node.actions) {
        if (action.targetId) {
          const candidate = `${action.targetId}__${instance.id}`;
          if (findNodeInTree(result, candidate)) action.targetId = candidate;
        }
      }
    }
    for (const child of node.children) remapTargets(child);
  };
  remapTargets(result);
  return result;
}

function findNodeInTree(root: SceneNode, id: string): SceneNode | undefined {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNodeInTree(child, id);
    if (found) return found;
  }
  return undefined;
}

/**
 * Render one instance to a plain scene tree: definition cloned, exposed
 * overrides (and instance breakpoint overrides when breakpoints are given)
 * applied to the root, slots filled from the instance.
 */
export function expandComponentInstance(
  instance: SceneNode,
  def: ComponentDef,
  breakpoints?: readonly Breakpoint[],
  targetId?: string | null,
): SceneNode {
  return expandComponentInstanceInternal(instance, new Map([[def.id, def]]), new Set(), breakpoints, targetId);
}

/** Expand every component instance in a tree; untouched branches are shared. */
export function expandComponentInstances(
  root: SceneNode,
  defs: readonly ComponentDef[],
  breakpoints?: readonly Breakpoint[],
  targetId?: string | null,
): SceneNode {
  const byId = new Map(defs.map((def) => [def.id, def]));
  const walk = (node: SceneNode): SceneNode => {
    if (node.component) {
      return expandComponentInstanceInternal(node, byId, new Set(), breakpoints, targetId);
    }
    let changed = false;
    const children = node.children.map(walk);
    children.forEach((child, i) => {
      if (child !== node.children[i]) changed = true;
    });
    let next = changed ? { ...node, children } : node;
    if (next.component?.slots) {
      const slots: Record<string, SceneNode[]> = {};
      let slotsChanged = false;
      for (const [name, slotChildren] of Object.entries(next.component.slots)) {
        slots[name] = slotChildren.map(walk);
        if (slots[name].some((child, i) => child !== slotChildren[i])) slotsChanged = true;
      }
      if (slotsChanged) next = { ...next, component: { ...next.component, slots } };
    }
    return next;
  };
  return walk(root);
}
