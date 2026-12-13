import { sortBreakpoints } from './breakpoints';
import type {
  Breakpoint,
  BuilderDocument,
  CanvasRatio,
  ComponentDef,
  ComponentFile,
  PageEntry,
  PageFile,
  ProjectFile,
  PropertyValue,
  SceneNode,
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

function parseProps(value: unknown, ctx: string): Record<string, PropertyValue> {
  if (value === undefined) return {};
  if (!isRecord(value)) fail(`${ctx}: props must be an object.`);
  const props: Record<string, PropertyValue> = {};
  for (const [key, entry] of Object.entries(value)) {
    props[key] = parsePropertyValue(entry, `${ctx} prop "${key}"`);
  }
  return props;
}

export function parseSceneNode(value: unknown, ctx = 'node'): SceneNode {
  if (!isRecord(value)) fail(`${ctx}: must be an object.`);
  const id = reqString(value, 'id', ctx);
  const type = reqString(value, 'type', ctx);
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
      if (Object.keys(parsed).length > 0) overrides[bpId] = parsed;
    }
    if (Object.keys(overrides).length > 0) node.overrides = overrides;
  }

  node.children = reqArray({ children: value.children ?? [] }, 'children', `${ctx} (${id})`).map(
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
    node.component = component;
  }

  if (value.editor !== undefined) {
    if (!isRecord(value.editor)) fail(`${ctx} (${id}): editor must be an object.`);
    const editor: SceneNode['editor'] = {};
    for (const key of ['locked', 'hidden', 'collapsed'] as const) {
      if (typeof value.editor[key] === 'boolean') editor[key] = value.editor[key] as boolean;
    }
    if (Object.keys(editor).length > 0) node.editor = editor;
  }

  return node;
}

function parseBreakpoint(value: unknown, ctx: string): Breakpoint {
  if (!isRecord(value)) fail(`${ctx}: must be an object.`);
  const width = value.width;
  if (typeof width !== 'number') fail(`${ctx}: "width" must be a number.`);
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
  const settings: ProjectFile['settings'] = {
    language: typeof settingsRaw.language === 'string' ? settingsRaw.language : 'en',
  };
  const baseUrl = optString(settingsRaw, 'baseUrl', 'project.settings');
  if (baseUrl !== undefined) settings.baseUrl = baseUrl;
  const favicon = optString(settingsRaw, 'favicon', 'project.settings');
  if (favicon !== undefined) settings.favicon = favicon;

  const pages: PageEntry[] = reqArray(value, 'pages', 'project').map((entry, i) => {
    if (!isRecord(entry)) fail(`project.pages[${i}]: must be an object.`);
    const slug = entry.slug;
    if (typeof slug !== 'string') fail(`project.pages[${i}]: "slug" must be a string.`);
    return { id: reqString(entry, 'id', `project.pages[${i}]`), slug };
  });
  const pageIds = new Set<string>();
  const slugs = new Set<string>();
  for (const page of pages) {
    if (pageIds.has(page.id)) fail(`duplicate page id: ${page.id}`);
    pageIds.add(page.id);
    if (slugs.has(page.slug)) fail(`duplicate page slug: ${page.slug}`);
    slugs.add(page.slug);
  }

  return {
    version: 1,
    id: reqString(value, 'id', 'project'),
    name: reqString(value, 'name', 'project'),
    settings,
    breakpoints: sortBreakpoints(
      reqArray(value, 'breakpoints', 'project').map((bp, i) => parseBreakpoint(bp, `project.breakpoints[${i}]`)),
    ),
    canvasRatios: (value.canvasRatios === undefined ? [] : reqArray(value, 'canvasRatios', 'project')).map(
      (ratio, i) => parseCanvasRatio(ratio, `project.canvasRatios[${i}]`),
    ),
    tokens: (value.tokens === undefined ? [] : reqArray(value, 'tokens', 'project')).map((group, i) =>
      parseTokenGroup(group, `project.tokens[${i}]`),
    ),
    components: (value.components === undefined ? [] : reqArray(value, 'components', 'project')).map(
      (def, i) => parseComponentDef(def, `project.components[${i}]`),
    ),
    pages,
  };
}

function parsePageData(value: unknown): PageFile {
  if (!isRecord(value)) fail('Page file must be an object.');
  assertVersion(value, 'page');
  const slug = value.slug;
  if (typeof slug !== 'string') fail('page: "slug" must be a string.');
  const page: PageFile = {
    version: 1,
    id: reqString(value, 'id', 'page'),
    name: reqString(value, 'name', 'page'),
    slug,
    title: typeof value.title === 'string' ? value.title : reqString(value, 'name', 'page'),
    description: typeof value.description === 'string' ? value.description : '',
    root: parseSceneNode(value.root, 'page.root'),
  };
  const socialImage = optString(value, 'socialImage', 'page');
  if (socialImage !== undefined) page.socialImage = socialImage;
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
  const data = JSON.parse(json) as Partial<BuilderDocument>;
  if (data.version !== 1 || !data.root) {
    throw new Error('Not a Website Builder document.');
  }
  return {
    version: 1,
    name: data.name ?? 'Untitled site',
    root: parseSceneNode(data.root, 'document.root'),
    updatedAt: data.updatedAt ?? new Date().toISOString(),
  };
}
