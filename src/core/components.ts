import { resolveEffectiveProps } from './breakpoints';
import { uid } from './document';
import type {
  Breakpoint,
  ComponentDef,
  ComponentSlotDef,
  ProjectFile,
  PropertyValue,
  SceneNode,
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
 * names the slot; instance children replace them, or their own children are
 * the default content when the instance supplies nothing.
 */

export const COMPONENT_TYPE = 'component';
export const COMPONENT_SLOT_TYPE = 'component-slot';

function cloneNode(node: SceneNode): SceneNode {
  const clone: SceneNode = { ...node, props: { ...node.props }, children: node.children.map(cloneNode) };
  if (node.overrides) {
    clone.overrides = Object.fromEntries(
      Object.entries(node.overrides).map(([bp, values]) => [bp, { ...values }]),
    );
  }
  if (node.component) {
    clone.component = { ...node.component };
    if (node.component.overrides) clone.component.overrides = { ...node.component.overrides };
    if (node.component.slots) {
      clone.component.slots = Object.fromEntries(
        Object.entries(node.component.slots).map(([name, children]) => [name, children.map(cloneNode)]),
      );
    }
  }
  if (node.editor) clone.editor = { ...node.editor };
  return clone;
}

export function createComponentDef(options: {
  id?: string;
  name: string;
  description?: string;
  root: SceneNode;
  exposedProps?: string[];
  slots?: ComponentSlotDef[];
}): ComponentDef {
  const slots = options.slots ?? [];
  const seen = new Set<string>();
  for (const slot of slots) {
    if (seen.has(slot.name)) throw new Error(`duplicate slot name: ${slot.name}`);
    seen.add(slot.name);
  }
  const def: ComponentDef = {
    id: options.id ?? uid(),
    name: options.name,
    root: options.root,
    exposedProps: options.exposedProps ?? [],
    slots,
  };
  if (options.description !== undefined) def.description = options.description;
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
  if (options.overrides && Object.keys(options.overrides).length > 0) {
    component.overrides = { ...options.overrides };
  }
  if (options.slots && Object.keys(options.slots).length > 0) {
    component.slots = { ...options.slots };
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

function slotNameOf(node: SceneNode): string | null {
  if (node.type !== COMPONENT_SLOT_TYPE) return null;
  const name = node.props.slot;
  return typeof name === 'string' && name !== '' ? name : null;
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
    if (child.type === COMPONENT_TYPE && child.component) {
      out.push(expandComponentInstanceInternal(child, defs, expanding, breakpoints, targetId));
    } else if (slotNameOf(child)) {
      const supplied = instance.component?.slots?.[slotNameOf(child) as string];
      const replacement = supplied && supplied.length > 0 ? supplied : child.children;
      out.push(...expandChildren(replacement, instance, defs, expanding, breakpoints, targetId).map(cloneNode));
    } else {
      const cloned = cloneNode(child);
      cloned.children = expandChildren(cloned.children, instance, defs, expanding, breakpoints, targetId);
      out.push(cloned);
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

  const nextExpanding = new Set(expanding).add(componentId);
  let tree = cloneNode(def.root);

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
  tree = { ...tree, props: { ...tree.props, ...applied } };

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
  return tree;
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
    if (node.type === COMPONENT_TYPE && node.component) {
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
