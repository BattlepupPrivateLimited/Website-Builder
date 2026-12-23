/**
 * Core data model for the builder.
 *
 * The scene is a tree of `SceneNode`s. Every node has a stable id and a `type`
 * that points at a `NodeDef` in the registry. Node definitions expose their
 * editable values through Godot-style property descriptors (type + hint +
 * usage flags), so the inspector, serializer and renderer all share one
 * contract instead of hard-coding HTML/CSS knowledge everywhere.
 */

export type ValueType = 'string' | 'text' | 'number' | 'boolean' | 'color' | 'enum';

/** Editor-facing hints, inspired by Godot's PROPERTY_HINT_*. */
export enum PropertyHint {
  None = 'none',
  /** Number range. hintString: "min,max,step". */
  Range = 'range',
  /** Dropdown. hintString: "value:Label,value:Label". */
  Enum = 'enum',
  /** Colour picker. */
  Color = 'color',
  /** Artist-friendly CSS length ("16px", "50%", "auto"). */
  CssLength = 'css-length',
  /** Multi-line text box. */
  Multiline = 'multiline',
  /** URL / file path. */
  Url = 'url',
  /** Internal page picker (options supplied by the inspector page context). */
  PageLink = 'page-link',
  /** Node-reference picker (options supplied as HTML ids by the inspector). */
  NodeRef = 'node-ref',
  /**
   * Content is HTML: renderers emit it after sanitizing with the shared
   * snippet sanitizer instead of escaping it (SPEC-0006 R22, ADR-0007).
   */
  RichHtml = 'rich-html',
}

/** Godot-style usage flags. Combine with bitwise OR. */
export enum PropertyUsage {
  None = 0,
  /** Included when the document is serialized. */
  Storage = 1 << 0,
  /** Visible in the inspector. */
  Editor = 1 << 1,
  /** Stored, but never shown in the inspector. */
  NoInspector = 1 << 2,
  /** Can be animated by a future timeline. */
  Animate = 1 << 3,
  /** Inspector shows the value but does not allow editing. */
  ReadOnly = 1 << 4,
  /** Hidden behind the "Advanced" fold in the inspector. */
  Advanced = 1 << 5,
}

/** The flag combination used by almost every property. */
export const INSPECTOR_USAGE = PropertyUsage.Storage | PropertyUsage.Editor;

export interface PropertyDef<T = unknown> {
  /** Machine name. Also the key used inside `node.props`. */
  name: string;
  /** Artist-facing label, e.g. "Background". */
  label: string;
  type: ValueType;
  default: T;
  hint?: PropertyHint;
  hintString?: string;
  usage?: PropertyUsage;
  /** Inspector section, e.g. "Appearance". Defaults to "General". */
  group?: string;
  tooltip?: string;
  /** CSS declaration written by this property, e.g. "background-color". */
  css?: string;
  /** HTML attribute written by this property, e.g. "src". */
  attr?: string;
  /** When true the value becomes the element's text content. */
  content?: boolean;
  /**
   * Optional artist-friendly mapping from the stored value to the CSS value.
   * Example: a column count of 3 -> "repeat(3, minmax(0, 1fr))".
   */
  format?: (value: unknown) => string;
}

export interface NodeDef {
  /** Stable identifier, e.g. "layout/stack". */
  type: string;
  label: string;
  category: string;
  /** HTML tag used when rendering. */
  tag: string;
  description?: string;
  properties: PropertyDef[];
  /** Styles applied before properties, e.g. display:flex for a stack. */
  baseStyle?: Record<string, string>;
  /** Whether the node can contain children. Defaults to true. */
  allowChildren?: boolean;
  /**
   * Phrasing (inline) element (SPEC-0006 R19): inline children of a text
   * container render inside its content flow, in order, instead of as block
   * siblings. Defaults to false. See `isInlineNodeType` in `registry.ts`.
   */
  inline?: boolean;
  /** Defaults for newly created nodes. */
  defaults?: { name?: string; props?: Record<string, PropertyValue> };
  /**
   * M6 hybrid nesting rules (SPEC-0005 Req 8): when present, this node type
   * may only be a direct child of one of these parent node types. Browsers
   * repair/break rendering for the listed cases (`li`, table parts,
   * `option`, `figcaption`), so these are hard blocks; everything else
   * nests freely. Enforced in core tree ops (`src/core/constraints.ts`).
   */
  allowedParentTypes?: readonly string[];
}

/** A reference to a design token by id, e.g. `{ token: 'color/primary' }`. */
export interface TokenRef {
  token: string;
}

export type PropertyValue = string | number | boolean | TokenRef;

export interface Breakpoint {
  id: string;
  name: string;
  /** Viewport width in px. Breakpoints are ordered ascending by width. */
  width: number;
  enabled: boolean;
}

export interface CanvasRatio {
  id: string;
  label: string; // "16:9"
  ratio: number; // width / height
}

export interface Token {
  id: string; // "color/primary"
  name: string; // "Primary"
  value: string; // "#7b6cf6"
  type?: string;
  description?: string;
}

export interface TokenGroup {
  id: string;
  name: string; // "Color"
  tokens: Token[];
}

export interface ComponentSlotDef {
  name: string;
  label: string;
}

export interface ComponentInstance {
  componentId: string;
  /**
   * Exposed definition properties overridden by this instance. Keys are
   * PropertyDef names on the definition root, or deep id paths
   * `root.<nodeId>.<property>` (SPEC-0006 R21).
   */
  overrides?: Record<string, PropertyValue>;
  /**
   * Allow instance-owned children in addition to the definition tree
   * (SPEC-0006 R21). Default false keeps the "use slots" rule.
   */
  allowChildren?: boolean;
  /** Slot name -> children supplied by this instance. */
  slots?: Record<string, SceneNode[]>;
  /**
   * M6 (#44): full replacement action list when the definition exposes
   * `actions` on its root and this instance overrides them.
   */
  actionOverrides?: NodeAction[];
}

/** Interactive state style layers (SPEC-0005 Req 30). */
export type InteractiveState = 'hover' | 'focus' | 'active';
export const INTERACTIVE_STATES: readonly InteractiveState[] = ['hover', 'focus', 'active'];

/**
 * One node interaction (SPEC-0005 Req 15-18, M6 #44): a trigger fires an
 * action. Targets are node ids on the same page (rename-safe: ids never
 * change when a node is renamed). `navigate` uses `pageId` XOR `url`.
 */
export interface NodeAction {
  id: string;
  trigger: 'click' | 'hover' | 'load' | 'submit';
  kind:
    | 'show'
    | 'hide'
    | 'toggle'
    | 'scroll-to'
    | 'navigate'
    | 'play-animation'
    | 'carousel-prev'
    | 'carousel-next'
    | 'carousel-go-to';
  /** Target node id (same page) for show/hide/toggle/scroll-to; clip id on
   * the same page for play-animation (SPEC-0008 A6); carousel track node
   * id for carousel-prev/next/go-to (SPEC-0006 M7.6). */
  index?: number;
  targetId?: string;
  /** Target page id for navigate-to-page. */
  pageId?: string;
  /** Absolute/relative URL for navigate-to-URL. */
  url?: string;
}

/** Node types carrying ::before/::after pseudo content (SPEC-0005 Req 29, M6 #42). */
export const PSEUDO_BEFORE_TYPE = 'pseudo-before';
export const PSEUDO_AFTER_TYPE = 'pseudo-after';
export function isPseudoType(type: string): boolean {
  return type === PSEUDO_BEFORE_TYPE || type === PSEUDO_AFTER_TYPE;
}

export interface ComponentDef {
  id: string;
  name: string;
  description?: string;
  root: SceneNode;
  /**
   * Properties instances may override: a root PropertyDef name, a scoped key
   * (`state:hover:color`), or a deep id path `root.<nodeId>.<property>`
   * (SPEC-0006 R21).
   */
  exposedProps: string[];
  slots: ComponentSlotDef[];
}

export interface SceneEditorState {
  locked?: boolean;
  hidden?: boolean;
  collapsed?: boolean;
  /** Editor-only group tags (SPEC-0008 parity G5): selection/search facets,
   * never exported. */
  groups?: string[];
  /** Godot unique-name flag (G11): the name must be unique in this tree. */
  uniqueName?: boolean;
}

export interface SceneNode {
  id: string;
  type: string;
  name: string;
  props: Record<string, PropertyValue>;
  /** Base values. */
  overrides?: Record<string, Record<string, PropertyValue>>; // breakpointId -> prop -> value
  children: SceneNode[];
  component?: ComponentInstance;
  editor?: SceneEditorState;
  /**
   * Interactive-state styles (SPEC-0005 Req 30): state -> prop -> value,
   * exported as `:hover`/`:focus`/`:active` rules. Base layer only
   * (per-breakpoint state overrides are not modelled).
   */
  stateProps?: Partial<Record<InteractiveState, Record<string, PropertyValue>>>;
  /** Node interactions (SPEC-0005 Req 15-18); absent = fires nothing. */
  actions?: NodeAction[];
}

export interface PageEntry {
  id: string;
  slug: string; // "" for home, "about", "blog/post"
  /** Navigation label override (defaults to the page name; SPEC-0006 R5). */
  navLabel?: string;
  /** Hidden from derived navigation (page still publishes; SPEC-0006 R5). */
  navHidden?: boolean;
}

/** Shared site chrome (SPEC-0006 R4): component ids composed around every
 * web page at export; per-page opt-outs live on PageFile.chrome. */
export interface ProjectChrome {
  headerId?: string;
  footerId?: string;
}

export interface PageChromeOptOut {
  header?: boolean;
  footer?: boolean;
}

/**
 * Named style bundle for one element type (SPEC-0006 R18/M7.9c): applying a
 * preset writes its values as ordinary props (no live link), so Reset and
 * per-node edits stay honest. Stored on the project, never exported.
 */
export interface StylePreset {
  id: string;
  name: string;
  /** NodeDef type id this preset applies to (per-type in v1). */
  elementType: string;
  props: Record<string, PropertyValue>;
  stateProps?: Partial<Record<InteractiveState, Record<string, PropertyValue>>>;
}

export interface ProjectSettings {
  baseUrl?: string;
  favicon?: string;
  /** Site-wide meta description fallback for pages without one (SPEC-0006 R8). */
  description?: string;
  language: string; // "en"
}

/**
 * A project asset file under `assets/` (M4, SPEC-0003). The manifest entry is
 * undoable project data; the file bytes live outside editor history (see
 * `src/core/assets.ts`). Optional in format v1: older projects omit it and
 * readers derive entries from the files present.
 */
export interface AssetEntry {
  /** Project-relative path, always `assets/<file>`. */
  path: string;
  /** Original file name as imported (display only; `path` is the safe form). */
  name: string;
  /** Content hash (SHA-256 hex when the platform could compute it). */
  hash?: string;
  size?: number;
  mime?: string;
}

export interface ProjectFile {
  version: 1;
  id: string;
  name: string;
  settings: ProjectSettings;
  breakpoints: Breakpoint[]; // sorted ascending by width
  canvasRatios: CanvasRatio[];
  tokens: TokenGroup[];
  components: ComponentDef[];
  /** Shared header/footer chrome components (SPEC-0006 R4); omitted = none. */
  chrome?: ProjectChrome;
  /** Named style bundles (SPEC-0006 R18); omitted when none exist. */
  stylePresets?: StylePreset[];
  /** CMS collections (M10): reusable data tables bound to template pages. */
  collections?: CollectionDef[];
  pages: PageEntry[]; // order = navigation order
  assets?: AssetEntry[];
}

/** CMS field kinds (M10 v1): plain values only; no relations yet. */
export type CollectionFieldType = 'text' | 'longtext' | 'number' | 'url' | 'date' | 'image';

export interface CollectionField {
  id: string;
  label: string;
  type: CollectionFieldType;
  required?: boolean;
}

export interface CollectionItem {
  id: string;
  /** Single URL segment under the template page's base slug. */
  slug: string;
  fields: Record<string, string | number>;
}

export interface CollectionDef {
  id: string;
  name: string;
  fields: CollectionField[];
  items: CollectionItem[];
}

/** Page output kind (SPEC-0007 R5): web pages publish to the site; print
 * designs are single-layout sheets exported as standalone HTML. */
export type PageKind = 'web' | 'print';

/** Fixed sheet size for a print design, stored explicitly in millimetres. */
export interface PrintFormat {
  widthMm: number;
  heightMm: number;
  orientation: 'portrait' | 'landscape';
  /** Safe-area inset from every trim edge, in mm (0 = content to the edge). */
  marginMm: number;
}

export interface PageFile {
  version: 1;
  id: string;
  name: string;
  slug: string; // "" for home, "about", "blog/post"
  title: string;
  description: string;
  socialImage?: string; // asset path
  /** Print designs only (SPEC-0007): undefined means a normal web page. */
  kind?: PageKind;
  /** Present iff kind === 'print'. */
  printFormat?: PrintFormat;
  /** Animation clips (SPEC-0008 A3): per-page AnimationPlayer-style library. */
  animations?: AnimationClip[];
  /** Per-page chrome opt-outs (SPEC-0006 R4); undefined fields inherit. */
  chrome?: PageChromeOptOut;
  /**
   * Collection template (M10): this page is a detail template — at export it
   * generates one page per collection item under `<slug>/<item slug>` with
   * `bind-field` node props replaced by item values. The template page
   * itself is not exported under its own slug.
   */
  collectionTemplate?: { collectionId: string };
  root: SceneNode;
}

/** Segment easing names (CSS animation-timing-function keywords). */
export type AnimationEasing = 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface AnimationKey {
  /** Seconds from clip start, within [0, duration]. */
  at: number;
  value: PropertyValue;
  /** Easing for the segment STARTING at this key. */
  easing?: AnimationEasing;
}

export interface AnimationTrack {
  id: string;
  /** Page node id this track animates (rename-safe, authored tree). */
  nodeId: string;
  /** PropertyDef name whose CSS mapping is animated. */
  property: string;
  keys: AnimationKey[];
}

export interface AnimationClip {
  id: string;
  name: string;
  /** Seconds, > 0. */
  duration: number;
  loop: boolean;
  autoplay: boolean;
  tracks: AnimationTrack[];
}

/** A portable, standalone component file for reuse across projects. */
export interface ComponentFile {
  version: 1;
  component: ComponentDef;
}

export interface BuilderDocument {
  version: 1;
  name: string;
  root: SceneNode;
  updatedAt: string;
}
