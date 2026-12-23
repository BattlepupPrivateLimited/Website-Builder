import { assertValidAssetPath } from './assets';
import { sortBreakpoints } from './breakpoints';
import { assertSlotContract } from './components';
import {
  ANIMATION_EASINGS,
  validateAnimationClip,
  type AnimationClip,
  type AnimationEasing,
  type AnimationTrack,
} from './animations';
import { COLLECTION_FIELD_TYPES } from './collections';
import { assertValidPrintFormat, assertValidSlug } from './project';
import { assertValidTokenValue, tokenCssVar } from './tokens';
import type {
  Breakpoint,
  BuilderDocument,
  CanvasRatio,
  CollectionDef,
  ComponentDef,
  ComponentFile,
  PageChromeOptOut,
  PageEntry,
  PageFile,
  ProjectFile,
  PropertyValue,
  SceneNode,
  StylePreset,
  TokenGroup,
} from './types';

/**
 * Versioned JSON file formats (SPEC-0001 req 5, 7): `project.json`,
 * `pages/<slug>.json`, a portable standalone component file, and the legacy
 * single-document format. Serializers write canonical form: breakpoints
 * sorted ascending, unknown fields dropped, optionals omitted (never null).
 * Parsers reject unknown versions and invalid shapes.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(message);
}

function reqString(record: Record<string, unknown>, key: string, ctx: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value === '') fail(`${ctx}: "${key}" must be a non-empty string.`);
  return value;
}

function optString(record: Record<string, unknown>, key: string, ctx: string): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') fail(`${ctx}: "${key}" must be a string.`);
  return value;
}

function reqArray(record: Record<string, unknown>, key: string, ctx: string): unknown[] {
  const value = record[key];
  if (!Array.isArray(value)) fail(`${ctx}: "${key}" must be an array.`);
  return value;
}

function parsePropertyValue(value: unknown, ctx: string): PropertyValue {
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (isRecord(value) && typeof value.token === 'string' && value.token !== '') {
    return { token: value.token };
  }
  return fail(`Invalid property value in ${ctx}: expected string, number, boolean or token ref.`);
}

/** Assign without triggering the `__proto__` setter of plain objects. */
function setOwn<T>(record: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(record, key, { value, enumerable: true, writable: true, configurable: true });
}

const ACTION_TRIGGERS = ['click', 'hover', 'load', 'submit'] as const;
const ACTION_KINDS = [
  'show',
  'hide',
  'toggle',
  'scroll-to',
  'navigate',
  'play-animation',
  'carousel-prev',
  'carousel-next',
  'carousel-go-to',
] as const;
const INTERACTIVE_STATES = ['hover', 'focus', 'active'] as const;

function parseActions(value: unknown, ctx: string): SceneNode['actions'] {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) fail(`${ctx}: actions must be an array.`);
  const actions = value.map((entry, i) => {
    const actx = `${ctx}.actions[${i}]`;
    if (!isRecord(entry)) fail(`${actx}: must be an object.`);
    const trigger = entry.trigger;
    if (typeof trigger !== 'string' || !(ACTION_TRIGGERS as readonly string[]).includes(trigger)) {
      fail(`${actx}: "trigger" must be one of ${ACTION_TRIGGERS.join('/')}.`);
    }
    const kind = entry.kind;
    if (typeof kind !== 'string' || !(ACTION_KINDS as readonly string[]).includes(kind)) {
      fail(`${actx}: "kind" must be one of ${ACTION_KINDS.join('/')}.`);
    }
    const action: NonNullable<SceneNode['actions']>[number] = {
      id: typeof entry.id === 'string' && entry.id !== '' ? entry.id : `action-${i}`,
      trigger: trigger as NonNullable<SceneNode['actions']>[number]['trigger'],
      kind: kind as NonNullable<SceneNode['actions']>[number]['kind'],
    };
    if (entry.targetId !== undefined) {
      if (typeof entry.targetId !== 'string' || entry.targetId === '') fail(`${actx}: "targetId" must be a non-empty string.`);
      action.targetId = entry.targetId;
    }
    if (entry.pageId !== undefined) {
      if (typeof entry.pageId !== 'string' || entry.pageId === '') fail(`${actx}: "pageId" must be a non-empty string.`);
      action.pageId = entry.pageId;
    }
    if (entry.url !== undefined) {
      if (typeof entry.url !== 'string') fail(`${actx}: "url" must be a string.`);
      action.url = entry.url;
    }
    if (entry.index !== undefined) {
      if (typeof entry.index !== 'number' || !Number.isInteger(entry.index) || entry.index < 0) {
        fail(`${actx}: "index" must be a non-negative integer.`);
      }
      action.index = entry.index;
    }
    return action;
  });
  return actions.length > 0 ? actions : undefined;
}

function parseStateProps(value: unknown, ctx: string): SceneNode['stateProps'] {
  if (value === undefined) return undefined;
  if (!isRecord(value)) fail(`${ctx}: stateProps must be an object.`);
  const out: NonNullable<SceneNode['stateProps']> = {};
  for (const [state, bucket] of Object.entries(value)) {
    if (!(INTERACTIVE_STATES as readonly string[]).includes(state)) {
      fail(`${ctx}: unknown interactive state "${state}".`);
    }
    const parsed = parseProps(bucket, `${ctx} state "${state}"`);
    if (Object.keys(parsed).length > 0) {
      (out as Record<string, Record<string, PropertyValue>>)[state] = parsed;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseProps(value: unknown, ctx: string): Record<string, PropertyValue> {
  if (value === undefined) return {};
  if (!isRecord(value)) fail(`${ctx}: props must be an object.`);
  const props: Record<string, PropertyValue> = {};
  for (const [key, entry] of Object.entries(value)) {
    setOwn(props, key, parsePropertyValue(entry, `${ctx} prop "${key}"`));
  }
  return props;
}

function assertUniqueNodeIds(root: SceneNode): void {
  const seen = new Set<string>();
  const walk = (node: SceneNode): void => {
    if (seen.has(node.id)) fail(`duplicate node id: ${node.id}`);
    seen.add(node.id);
    for (const child of node.children) walk(child);
    if (node.component?.slots) {
      for (const slotChildren of Object.values(node.component.slots)) {
        for (const child of slotChildren) walk(child);
      }
    }
  };
  walk(root);
}

export function parseSceneNode(value: unknown, ctx = 'node'): SceneNode {
  if (!isRecord(value)) fail(`${ctx}: must be an object.`);
  const id = reqString(value, 'id', ctx);
  const type = reqString(value, 'type', ctx);
  if (value.name !== undefined && typeof value.name !== 'string') {
    fail(`${ctx} (${id}): "name" must be a string.`);
  }
  const name = typeof value.name === 'string' ? value.name : type;

  const node: SceneNode = {
    id,
    type,
    name,
    props: parseProps(value.props, `${ctx} (${id})`),
    children: [],
  };

  if (value.overrides !== undefined) {
    if (!isRecord(value.overrides)) fail(`${ctx} (${id}): overrides must be an object.`);
    const overrides: SceneNode['overrides'] = {};
    for (const [bpId, bucket] of Object.entries(value.overrides)) {
      const parsed = parseProps(bucket, `${ctx} (${id}) override "${bpId}"`);
      if (Object.keys(parsed).length > 0) setOwn(overrides, bpId, parsed);
    }
    if (Object.keys(overrides).length > 0) node.overrides = overrides;
  }

  node.children = reqArray(
    { children: value.children === undefined ? [] : value.children },
    'children',
    `${ctx} (${id})`,
  ).map(
    (child, i) => parseSceneNode(child, `${ctx} (${id}).children[${i}]`),
  );

  if (value.component !== undefined) {
    if (!isRecord(value.component)) fail(`${ctx} (${id}): component must be an object.`);
    const component: SceneNode['component'] = {
      componentId: reqString(value.component, 'componentId', `${ctx} (${id}).component`),
    };
    if (value.component.overrides !== undefined) {
      const overrides = parseProps(value.component.overrides, `${ctx} (${id}).component.overrides`);
      if (Object.keys(overrides).length > 0) component.overrides = overrides;
    }
    if (value.component.slots !== undefined) {
      if (!isRecord(value.component.slots)) fail(`${ctx} (${id}): component.slots must be an object.`);
      const slots: Record<string, SceneNode[]> = {};
      for (const [slotName, slotChildren] of Object.entries(value.component.slots)) {
        if (!Array.isArray(slotChildren)) fail(`${ctx} (${id}): slot "${slotName}" must be an array.`);
        slots[slotName] = slotChildren.map((child, i) =>
          parseSceneNode(child, `${ctx} (${id}).slots.${slotName}[${i}]`),
        );
      }
      if (Object.keys(slots).length > 0) component.slots = slots;
    }
    const actionOverrides = parseActions(value.component.actionOverrides, `${ctx} (${id}).component.actionOverrides`);
    if (actionOverrides) component.actionOverrides = actionOverrides;
    if (value.component.allowChildren !== undefined) {
      if (typeof value.component.allowChildren !== 'boolean') {
        fail(`${ctx} (${id}): component.allowChildren must be a boolean.`);
      }
      if (value.component.allowChildren) component.allowChildren = true;
    }
    node.component = component;
  }

  if (value.editor !== undefined) {
    if (!isRecord(value.editor)) fail(`${ctx} (${id}): editor must be an object.`);
    const editor: SceneNode['editor'] = {};
    for (const key of ['locked', 'hidden', 'collapsed', 'uniqueName'] as const) {
      const flag = value.editor[key];
      if (flag === undefined) continue;
      if (typeof flag !== 'boolean') fail(`${ctx} (${id}): editor "${key}" must be a boolean.`);
      editor[key] = flag;
    }
    if (value.editor.groups !== undefined) {
      if (!Array.isArray(value.editor.groups) || value.editor.groups.some((g) => typeof g !== 'string')) {
        fail(`${ctx} (${id}): editor "groups" must be an array of strings.`);
      }
      const groups = (value.editor.groups as string[]).map((g) => g.trim()).filter(Boolean);
      if (groups.length > 0) editor.groups = [...new Set(groups)];
    }
    if (Object.keys(editor).length > 0) node.editor = editor;
  }

  const stateProps = parseStateProps(value.stateProps, `${ctx} (${id})`);
  if (stateProps) node.stateProps = stateProps;
  const actions = parseActions(value.actions, `${ctx} (${id})`);
  if (actions) node.actions = actions;

  return node;
}

function parseBreakpoint(value: unknown, ctx: string): Breakpoint {
  if (!isRecord(value)) fail(`${ctx}: must be an object.`);
  const width = value.width;
  if (typeof width !== 'number') fail(`${ctx}: "width" must be a number.`);
  if (value.enabled !== undefined && typeof value.enabled !== 'boolean') {
    fail(`${ctx}: "enabled" must be a boolean.`);
  }
  return {
    id: reqString(value, 'id', ctx),
    name: reqString(value, 'name', ctx),
    width,
    enabled: typeof value.enabled === 'boolean' ? value.enabled : true,
  };
}

function parseCanvasRatio(value: unknown, ctx: string): CanvasRatio {
  if (!isRecord(value)) fail(`${ctx}: must be an object.`);
  const ratio = value.ratio;
  if (typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio <= 0) {
    fail(`${ctx}: "ratio" must be a positive number.`);
  }
  return { id: reqString(value, 'id', ctx), label: reqString(value, 'label', ctx), ratio };
}

function parseTokenGroup(value: unknown, ctx: string): TokenGroup {
  if (!isRecord(value)) fail(`${ctx}: must be an object.`);
  const tokens = reqArray(value, 'tokens', ctx).map((entry, i) => {
    if (!isRecord(entry)) fail(`${ctx}.tokens[${i}]: must be an object.`);
    const token: TokenGroup['tokens'][number] = {
      id: reqString(entry, 'id', `${ctx}.tokens[${i}]`),
      name: reqString(entry, 'name', `${ctx}.tokens[${i}]`),
      value: reqString(entry, 'value', `${ctx}.tokens[${i}]`),
    };
    assertValidTokenValue(token);
    const type = optString(entry, 'type', `${ctx}.tokens[${i}]`);
    if (type !== undefined) token.type = type;
    const description = optString(entry, 'description', `${ctx}.tokens[${i}]`);
    if (description !== undefined) token.description = description;
    return token;
  });
  return { id: reqString(value, 'id', ctx), name: reqString(value, 'name', ctx), tokens };
}

export function parseComponentDef(value: unknown, ctx = 'component'): ComponentDef {
  if (!isRecord(value)) fail(`${ctx}: must be an object.`);
  const def: ComponentDef = {
    id: reqString(value, 'id', ctx),
    name: reqString(value, 'name', ctx),
    root: parseSceneNode(value.root, `${ctx}.root`),
    exposedProps: reqArray(value, 'exposedProps', ctx).map((entry, i) => {
      if (typeof entry !== 'string') fail(`${ctx}.exposedProps[${i}]: must be a string.`);
      return entry;
    }),
    slots: reqArray(value, 'slots', ctx).map((entry, i) => {
      if (!isRecord(entry)) fail(`${ctx}.slots[${i}]: must be an object.`);
      return {
        name: reqString(entry, 'name', `${ctx}.slots[${i}]`),
        label: reqString(entry, 'label', `${ctx}.slots[${i}]`),
      };
    }),
  };
  const description = optString(value, 'description', ctx);
  if (description !== undefined) def.description = description;
  const slotNames = new Set<string>();
  for (const slot of def.slots) {
    if (slotNames.has(slot.name)) fail(`${ctx}: duplicate slot name: ${slot.name}`);
    slotNames.add(slot.name);
  }
  const exposed = new Set<string>();
  for (const prop of def.exposedProps) {
    if (exposed.has(prop)) fail(`${ctx}: duplicate exposed property: ${prop}`);
    exposed.add(prop);
  }
  assertUniqueNodeIds(def.root);
  assertSlotContract(def);
  return def;
}

function assertVersion(data: Record<string, unknown>, kind: string): void {
  if (data.version !== 1) {
    fail(`Unsupported ${kind} version: ${String(data.version)}. Expected 1.`);
  }
}

function parseProjectData(value: unknown): ProjectFile {
  if (!isRecord(value)) fail('Project file must be an object.');
  assertVersion(value, 'project');

  const settingsRaw = value.settings === undefined ? {} : value.settings;
  if (!isRecord(settingsRaw)) fail('project.settings: must be an object.');
  if (settingsRaw.language !== undefined && typeof settingsRaw.language !== 'string') {
    fail('project.settings: "language" must be a string.');
  }
  const settings: ProjectFile['settings'] = {
    language: typeof settingsRaw.language === 'string' ? settingsRaw.language : 'en',
  };
  const baseUrl = optString(settingsRaw, 'baseUrl', 'project.settings');
  if (baseUrl !== undefined) settings.baseUrl = baseUrl;
  const favicon = optString(settingsRaw, 'favicon', 'project.settings');
  if (favicon !== undefined) settings.favicon = favicon;
  const description = optString(settingsRaw, 'description', 'project.settings');
  if (description !== undefined) settings.description = description;

  const pages: PageEntry[] = reqArray(value, 'pages', 'project').map((entry, i) => {
    if (!isRecord(entry)) fail(`project.pages[${i}]: must be an object.`);
    const slug = entry.slug;
    if (typeof slug !== 'string') fail(`project.pages[${i}]: "slug" must be a string.`);
    assertValidSlug(slug);
    const parsed: PageEntry = { id: reqString(entry, 'id', `project.pages[${i}]`), slug };
    const navLabel = optString(entry, 'navLabel', `project.pages[${i}]`);
    if (navLabel !== undefined) parsed.navLabel = navLabel;
    if (entry.navHidden !== undefined) {
      if (typeof entry.navHidden !== 'boolean') fail(`project.pages[${i}]: "navHidden" must be a boolean.`);
      parsed.navHidden = entry.navHidden;
    }
    return parsed;
  });
  const pageIds = new Set<string>();
  const slugs = new Set<string>();
  for (const page of pages) {
    if (pageIds.has(page.id)) fail(`duplicate page id: ${page.id}`);
    pageIds.add(page.id);
    if (slugs.has(page.slug)) fail(`duplicate page slug: ${page.slug}`);
    slugs.add(page.slug);
  }
  // Home ('' slug) and a page slugged "index" both map to pages/index.json.
  if (slugs.has('') && slugs.has('index')) {
    fail('duplicate page file path: slug "" (home) and slug "index" both map to pages/index.json.');
  }

  const canvasRatios = (
    value.canvasRatios === undefined ? [] : reqArray(value, 'canvasRatios', 'project')
  ).map((ratio, i) => parseCanvasRatio(ratio, `project.canvasRatios[${i}]`));
  const ratioIds = new Set<string>();
  for (const ratio of canvasRatios) {
    if (ratioIds.has(ratio.id)) fail(`duplicate canvas ratio id: ${ratio.id}`);
    ratioIds.add(ratio.id);
  }

  const tokens = (value.tokens === undefined ? [] : reqArray(value, 'tokens', 'project')).map((group, i) =>
    parseTokenGroup(group, `project.tokens[${i}]`),
  );
  const groupIds = new Set<string>();
  const tokenIds = new Set<string>();
  const tokenVars = new Set<string>();
  for (const group of tokens) {
    if (groupIds.has(group.id)) fail(`duplicate token group id: ${group.id}`);
    groupIds.add(group.id);
    for (const token of group.tokens) {
      if (tokenIds.has(token.id)) fail(`duplicate token id: ${token.id}`);
      tokenIds.add(token.id);
      const varName = tokenCssVar(token.id);
      if (tokenVars.has(varName)) fail(`duplicate token CSS variable: ${varName}`);
      tokenVars.add(varName);
    }
  }

  const components = (value.components === undefined ? [] : reqArray(value, 'components', 'project')).map(
    (def, i) => parseComponentDef(def, `project.components[${i}]`),
  );
  const componentIds = new Set<string>();
  for (const def of components) {
    if (componentIds.has(def.id)) fail(`duplicate component id: ${def.id}`);
    componentIds.add(def.id);
  }

  // Optional v1 asset manifest (M4): absent on older projects. Entries must
  // point at safe `assets/<file>` paths with unique targets.
  let assets: ProjectFile['assets'];
  if (value.assets !== undefined) {
    const assetPaths = new Set<string>();
    assets = reqArray(value, 'assets', 'project').map((entry, i) => {
      const ctx = `project.assets[${i}]`;
      if (!isRecord(entry)) fail(`${ctx}: must be an object.`);
      const path = reqString(entry, 'path', ctx);
      assertValidAssetPath(path);
      if (assetPaths.has(path)) fail(`duplicate asset path: ${path}`);
      assetPaths.add(path);
      const parsed: NonNullable<ProjectFile['assets']>[number] = {
        path,
        name: reqString(entry, 'name', ctx),
      };
      const hash = optString(entry, 'hash', ctx);
      if (hash !== undefined) parsed.hash = hash;
      if (entry.size !== undefined) {
        if (typeof entry.size !== 'number' || !Number.isFinite(entry.size) || entry.size < 0) {
          fail(`${ctx}: "size" must be a non-negative number.`);
        }
        parsed.size = entry.size;
      }
      const mime = optString(entry, 'mime', ctx);
      if (mime !== undefined) parsed.mime = mime;
      return parsed;
    });
    if (assets.length === 0) assets = undefined;
  }

  // CMS collections (M10): optional data tables; omitted when empty.
  let collections: ProjectFile['collections'];
  if (value.collections !== undefined) {
    const parsed = parseCollections(value.collections);
    if (parsed.length > 0) collections = parsed;
  }

  // Style presets (SPEC-0006 R18): optional bundles; omitted when empty.
  let stylePresets: ProjectFile['stylePresets'];
  if (value.stylePresets !== undefined) {
    const parsed = parseStylePresets(value.stylePresets);
    if (parsed.length > 0) stylePresets = parsed;
  }

  // Shared chrome (SPEC-0006 R4): optional component refs; omitted when empty.
  let chrome: ProjectFile['chrome'];
  if (value.chrome !== undefined) {
    if (!isRecord(value.chrome)) fail('project.chrome: must be an object.');
    const headerId = optString(value.chrome, 'headerId', 'project.chrome');
    const footerId = optString(value.chrome, 'footerId', 'project.chrome');
    if (headerId !== undefined || footerId !== undefined) {
      chrome = {
        ...(headerId !== undefined ? { headerId } : {}),
        ...(footerId !== undefined ? { footerId } : {}),
      };
    }
  }

  return {
    version: 1,
    id: reqString(value, 'id', 'project'),
    name: reqString(value, 'name', 'project'),
    settings,
    breakpoints: sortBreakpoints(
      reqArray(value, 'breakpoints', 'project').map((bp, i) => parseBreakpoint(bp, `project.breakpoints[${i}]`)),
    ),
    canvasRatios,
    tokens,
    components,
    pages,
    ...(assets ? { assets } : {}),
    ...(chrome ? { chrome } : {}),
    ...(collections ? { collections } : {}),
    ...(stylePresets ? { stylePresets } : {}),
  };
}

function parseCollections(value: unknown): CollectionDef[] {
  if (!Array.isArray(value)) fail('project.collections: must be an array.');
  const collectionIds = new Set<string>();
  return value.map((raw, ci) => {
    const ctx = `project.collections[${ci}]`;
    if (!isRecord(raw)) fail(`${ctx}: must be an object.`);
    const id = reqString(raw, 'id', ctx);
    if (collectionIds.has(id)) fail(`duplicate collection id: ${id}`);
    collectionIds.add(id);
    const name = reqString(raw, 'name', ctx);
    const fieldIds = new Set<string>();
    const fields = reqArray(raw, 'fields', ctx).map((rawField, fi) => {
      const fctx = `${ctx}.fields[${fi}]`;
      if (!isRecord(rawField)) fail(`${fctx}: must be an object.`);
      const fid = reqString(rawField, 'id', fctx);
      if (fieldIds.has(fid)) fail(`duplicate collection field id: ${fid} in ${ctx}`);
      fieldIds.add(fid);
      const type = rawField.type;
      if (typeof type !== 'string' || !(COLLECTION_FIELD_TYPES as readonly string[]).includes(type)) {
        fail(`${fctx}: "type" must be one of ${COLLECTION_FIELD_TYPES.join(', ')}.`);
      }
      const field: CollectionDef['fields'][number] = {
        id: fid,
        label: reqString(rawField, 'label', fctx),
        type: type as CollectionDef['fields'][number]['type'],
      };
      if (rawField.required !== undefined) {
        if (typeof rawField.required !== 'boolean') fail(`${fctx}: "required" must be a boolean.`);
        field.required = rawField.required;
      }
      return field;
    });
    const itemIds = new Set<string>();
    const itemSlugs = new Set<string>();
    const items = reqArray(raw, 'items', ctx).map((rawItem, ii) => {
      const ictx = `${ctx}.items[${ii}]`;
      if (!isRecord(rawItem)) fail(`${ictx}: must be an object.`);
      const iid = reqString(rawItem, 'id', ictx);
      if (itemIds.has(iid)) fail(`duplicate collection item id: ${iid} in ${ctx}`);
      itemIds.add(iid);
      const slug = reqString(rawItem, 'slug', ictx);
      if (slug.includes('/')) fail(`${ictx}: item slug must be a single segment, got "${slug}".`);
      try {
        assertValidSlug(slug);
      } catch (error) {
        fail(error instanceof Error ? error.message : `${ictx}: invalid slug.`);
      }
      if (itemSlugs.has(slug)) fail(`duplicate collection item slug: ${slug} in ${ctx}`);
      itemSlugs.add(slug);
      if (!isRecord(rawItem.fields)) fail(`${ictx}: "fields" must be an object.`);
      const fields: Record<string, string | number> = {};
      for (const [key, fieldValue] of Object.entries(rawItem.fields)) {
        if (!fieldIds.has(key)) fail(`${ictx}: unknown field "${key}" (not declared in ${ctx}).`);
        if (typeof fieldValue !== 'string' && typeof fieldValue !== 'number') {
          fail(`${ictx}.fields.${key}: expected string or number.`);
        }
        fields[key] = fieldValue;
      }
      return { id: iid, slug, fields };
    });
    return { id, name, fields, items };
  });
}

function parseStylePresets(value: unknown): StylePreset[] {
  if (!Array.isArray(value)) fail('project.stylePresets: must be an array.');
  const seen = new Set<string>();
  return value.map((entry, i) => {
    const ctx = `project.stylePresets[${i}]`;
    if (!isRecord(entry)) fail(`${ctx}: must be an object.`);
    const id = reqString(entry, 'id', ctx);
    if (seen.has(id)) fail(`duplicate style preset id: ${id}`);
    seen.add(id);
    const preset: StylePreset = {
      id,
      name: reqString(entry, 'name', ctx),
      elementType: reqString(entry, 'elementType', ctx),
      props: parseProps(entry.props, ctx),
    };
    const stateProps = parseStateProps(entry.stateProps, `${ctx}.stateProps`);
    if (stateProps) preset.stateProps = stateProps;
    return preset;
  });
}

function parseAnimations(value: unknown): AnimationClip[] {
  if (!Array.isArray(value)) fail('page: "animations" must be an array.');
  const clips: AnimationClip[] = value.map((rawClip, ci) => {
    const ctx = `page.animations[${ci}]`;
    if (!isRecord(rawClip)) fail(`${ctx} must be an object.`);
    if (typeof rawClip.duration !== 'number') fail(`${ctx}: "duration" must be a number.`);
    for (const flag of ['loop', 'autoplay'] as const) {
      if (rawClip[flag] !== undefined && typeof rawClip[flag] !== 'boolean') {
        fail(`${ctx}: "${flag}" must be a boolean.`);
      }
    }
    if (!Array.isArray(rawClip.tracks)) fail(`${ctx}: "tracks" must be an array.`);
    const tracks: AnimationTrack[] = (rawClip.tracks as unknown[]).map((rawTrack, ti) => {
      const tctx = `${ctx}.tracks[${ti}]`;
      if (!isRecord(rawTrack)) fail(`${tctx} must be an object.`);
      if (!Array.isArray(rawTrack.keys)) fail(`${tctx}: "keys" must be an array.`);
      const keys = (rawTrack.keys as unknown[]).map((rawKey, ki) => {
        if (!isRecord(rawKey)) fail(`${tctx}.keys[${ki}] must be an object.`);
        if (typeof rawKey.at !== 'number' || !Number.isFinite(rawKey.at)) {
          fail(`${tctx}.keys[${ki}]: "at" must be a finite number.`);
        }
        let easing: AnimationEasing | undefined;
        if (rawKey.easing !== undefined) {
          if (typeof rawKey.easing !== 'string' || !(ANIMATION_EASINGS as readonly string[]).includes(rawKey.easing)) {
            fail(`${tctx}.keys[${ki}]: unknown easing "${String(rawKey.easing)}".`);
          }
          easing = rawKey.easing as AnimationEasing;
        }
        return {
          at: rawKey.at,
          value: parsePropertyValue(rawKey.value, `${tctx}.keys[${ki}]`),
          ...(easing ? { easing } : {}),
        };
      });
      return {
        id: reqString(rawTrack, 'id', tctx),
        nodeId: reqString(rawTrack, 'nodeId', tctx),
        property: reqString(rawTrack, 'property', tctx),
        keys,
      };
    });
    const clip: AnimationClip = {
      id: reqString(rawClip, 'id', ctx),
      name: reqString(rawClip, 'name', ctx),
      duration: rawClip.duration,
      loop: rawClip.loop === true,
      autoplay: rawClip.autoplay === true,
      tracks,
    };
    try {
      validateAnimationClip(clip);
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Invalid animation clip.');
    }
    return clip;
  });
  const seen = new Set<string>();
  for (const clip of clips) {
    if (seen.has(clip.id)) fail(`Duplicate animation clip id "${clip.id}".`);
    seen.add(clip.id);
  }
  return clips;
}

function parsePageData(value: unknown): PageFile {
  if (!isRecord(value)) fail('Page file must be an object.');
  assertVersion(value, 'page');
  const slug = value.slug;
  if (typeof slug !== 'string') fail('page: "slug" must be a string.');
  assertValidSlug(slug);
  if (value.title !== undefined && typeof value.title !== 'string') fail('page: "title" must be a string.');
  if (value.description !== undefined && typeof value.description !== 'string') {
    fail('page: "description" must be a string.');
  }
  const page: PageFile = {
    version: 1,
    id: reqString(value, 'id', 'page'),
    name: reqString(value, 'name', 'page'),
    slug,
    title: typeof value.title === 'string' ? value.title : reqString(value, 'name', 'page'),
    description: typeof value.description === 'string' ? value.description : '',
    root: parseSceneNode(value.root, 'page.root'),
  };
  assertUniqueNodeIds(page.root);
  const socialImage = optString(value, 'socialImage', 'page');
  if (socialImage !== undefined) page.socialImage = socialImage;
  // Print designs (SPEC-0007 R5): kind/printFormat are optional and additive;
  // a format without the kind (or vice versa) is a malformed file, not a guess.
  if (value.kind !== undefined && value.kind !== 'web' && value.kind !== 'print') {
    fail('page: "kind" must be "web" or "print".');
  }
  if (value.kind === 'print') {
    const format = value.printFormat;
    if (!isRecord(format)) fail('page: "printFormat" must be an object for print pages.');
    const { widthMm, heightMm, orientation, marginMm } = format as Record<string, unknown>;
    if (
      typeof widthMm !== 'number' ||
      typeof heightMm !== 'number' ||
      typeof marginMm !== 'number' ||
      (orientation !== 'portrait' && orientation !== 'landscape')
    ) {
      fail('page: "printFormat" needs numeric widthMm/heightMm/marginMm and an orientation.');
    }
    const printFormat = {
      widthMm: widthMm as number,
      heightMm: heightMm as number,
      orientation: orientation as 'portrait' | 'landscape',
      marginMm: marginMm as number,
    };
    try {
      assertValidPrintFormat(printFormat);
    } catch (error) {
      fail(error instanceof Error ? error.message : 'Invalid printFormat.');
    }
    page.kind = 'print';
    page.printFormat = printFormat;
  } else if (value.printFormat !== undefined) {
    fail('page: "printFormat" requires kind "print".');
  }
  if (value.animations !== undefined) {
    page.animations = parseAnimations(value.animations);
  }
  if (value.chrome !== undefined) {
    if (!isRecord(value.chrome)) fail('page: "chrome" must be an object.');
    const parsedChrome: PageChromeOptOut = {};
    for (const field of ['header', 'footer'] as const) {
      const flag = value.chrome[field];
      if (flag !== undefined) {
        if (typeof flag !== 'boolean') fail(`page.chrome: "${field}" must be a boolean.`);
        parsedChrome[field] = flag;
      }
    }
    if (parsedChrome.header !== undefined || parsedChrome.footer !== undefined) page.chrome = parsedChrome;
  }
  // Collection template (M10): optional binding to a project collection.
  if (value.collectionTemplate !== undefined) {
    if (!isRecord(value.collectionTemplate)) fail('page: "collectionTemplate" must be an object.');
    if (page.kind === 'print') fail('page: print pages cannot be collection templates.');
    page.collectionTemplate = {
      collectionId: reqString(value.collectionTemplate, 'collectionId', 'page.collectionTemplate'),
    };
  }
  return page;
}

function canonical(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function serializeProject(project: ProjectFile): string {
  return canonical(parseProjectData(project));
}

export function parseProject(json: string): ProjectFile {
  return parseProjectData(JSON.parse(json) as unknown);
}

export function serializePage(page: PageFile): string {
  return canonical(parsePageData(page));
}

export function parsePage(json: string): PageFile {
  return parsePageData(JSON.parse(json) as unknown);
}

/** Standalone component file: copy between projects to reuse a component. */
export function serializeComponentFile(def: ComponentDef): string {
  const file: ComponentFile = { version: 1, component: parseComponentDef(def) };
  return canonical(file);
}

export function parseComponentFile(json: string): ComponentDef {
  const data = JSON.parse(json) as unknown;
  if (!isRecord(data)) fail('Component file must be an object.');
  assertVersion(data, 'component file');
  return parseComponentDef(data.component, 'component');
}

// --- Legacy single-document format (pre-M1 editor autosave) ---

export function serializeDocument(document: BuilderDocument): string {
  return canonical({
    version: 1,
    name: document.name,
    updatedAt: document.updatedAt,
    root: parseSceneNode(document.root, 'document.root'),
  });
}

export function parseDocument(json: string): BuilderDocument {
  const data = JSON.parse(json) as unknown;
  if (!isRecord(data) || data.version !== 1 || !data.root) {
    throw new Error('Not a Website Builder document.');
  }
  if (data.name !== undefined && typeof data.name !== 'string') {
    throw new Error('Not a Website Builder document: "name" must be a string.');
  }
  if (data.updatedAt !== undefined && typeof data.updatedAt !== 'string') {
    throw new Error('Not a Website Builder document: "updatedAt" must be a string.');
  }
  return {
    version: 1,
    name: typeof data.name === 'string' ? data.name : 'Untitled site',
    root: parseSceneNode(data.root, 'document.root'),
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
  };
}
