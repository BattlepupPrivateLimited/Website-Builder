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
 * names the slot; instance children replace them (an explicitly empty slot
 * clears the default), or their own children are the default content when
 * the instance supplies nothing. Declared slots must match the placeholders
 * (`assertSlotContract`). The `setInstance*` setters take no definition, so
 * exposed/slot validation for them happens at expansion time; direct
 * `children` on an instance are rejected at expansion rather than dropped.
 */

export const COMPONENT_TYPE = 'component';
export const COMPONENT_SLOT_TYPE = 'component-slot';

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
  if (node.component) {
    clone.component = { ...node.component };
    if (node.component.overrides) clone.component.overrides = cloneProps(node.component.overrides);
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
  for (const slotName of Object.keys(instance.component?.slots ?? {})) {
    if (!def.slots.some((slot) => slot.name === slotName)) {
      throw new Error(`unknown slot "${slotName}" for component "${def.id}" (supplied content would be dropped).`);
    }
  }
  if (instance.children.length > 0) {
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
  // Apply after slot replacement so overrides on a root-slot definition are not lost.
  return { ...tree, props: { ...tree.props, ...applied } };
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
