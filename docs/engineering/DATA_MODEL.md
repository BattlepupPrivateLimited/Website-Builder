# DATA_MODEL

- **Status**: draft
- **Owner**: programmer
- **Update when**: the on-disk format or scene schema changes (also update an ADR).

## Conventions

- Node/project ids: short random strings (`a1b2c3d4`).
- Slugs: lowercase, hyphenated; a page slug may contain `/` for nesting.
- Property values: `string | number | boolean | TokenRef`.
- Optional fields are omitted, never written as `null`.
- Files are UTF-8 JSON, 2-space indent, stable key order where practical.

```ts
type TokenRef = { token: string }; // token id, e.g. "color/primary"
type PropertyValue = string | number | boolean | TokenRef;
```

## Project file - `project.json`

```ts
interface ProjectFile {
  version: 1;
  id: string;
  name: string;
  settings: {
    baseUrl?: string;
    favicon?: string;
    description?: string; // site-wide meta description fallback (M7 R8)
    language: string; // "en"
  };
  breakpoints: Breakpoint[];      // sorted ascending by width
  canvasRatios: CanvasRatio[];
  tokens: TokenGroup[];
  components: ComponentDef[];
  pages: PageEntry[];            // order = navigation order
  assets?: AssetEntry[];         // M4 manifest (ADR-0006); omitted on older v1 files
}

interface Breakpoint {
  id: string;
  name: string;                  // "Mobile"
  width: number;                 // 375
  enabled: boolean;
}

interface CanvasRatio {
  id: string;
  label: string;                 // "16:9"
  ratio: number;                 // width / height
}
```

## Assets (M4, ADR-0006)

```ts
interface AssetEntry {
  path: string;    // always "assets/<file>" (sanitized single segment)
  name: string;    // original imported file name (display)
  hash?: string;   // SHA-256 hex when the platform computed it
  size?: number;
  mime?: string;
}
```

Manifest entries are undoable project data in `project.json`; file bytes
live outside editor history (session map + IndexedDB draft) keyed by path.
Import dedupes by hash+size (first path wins); different content under the
same sanitized name gets `-1`, `-2`, … before the extension. Readers derive
entries for unlisted files under `assets/` and keep byte-less entries listed
(project save then blocks by name; site export warns).

## Page file - `pages/<slug>.json` (home: `pages/index.json`)

```ts
interface PageFile {
  version: 1;
  id: string;
  name: string;
  slug: string;                  // "" for home, "about", "blog/post"
  title: string;
  description: string;
  socialImage?: string;          // asset path
  root: SceneNode;
}
```

## Scene node

```ts
interface SceneNode {
  id: string;
  type: string;                  // registry id, e.g. "layout/stack"
  name: string;
  props: Record<string, PropertyValue>;                 // base values
  overrides?: Record<string, Record<string, PropertyValue>>; // breakpointId -> prop -> value
  children: SceneNode[];
  component?: ComponentInstance;
  editor?: { locked?: boolean; hidden?: boolean; collapsed?: boolean };
  stateProps?: Partial<Record<'hover'|'focus'|'active', Record<string, PropertyValue>>>; // M6 #42
  actions?: NodeAction[];        // M6 #44 interactions (absent = none)
}

interface NodeAction {
  id: string;
  trigger: 'click' | 'hover' | 'load' | 'submit';
  kind: 'show' | 'hide' | 'toggle' | 'scroll-to' | 'navigate';
  targetId?: string;  // same-page node id (rename-safe) for show/hide/toggle/scroll-to
  pageId?: string;    // navigate-to-page
  url?: string;       // navigate-to-URL (sanitized at export)
}

interface ComponentInstance {
  componentId: string;
  overrides?: Record<string, PropertyValue>; // exposed keys: root prop, scoped key, or deep id path
  allowChildren?: boolean;                   // R21: instance-owned children render after the definition tree
  slots?: Record<string, SceneNode[]>;        // slot name -> children
  actionOverrides?: NodeAction[];             // M6: whole-list override when `actions` is exposed
}
```

M6 model additions (SPEC-0005): universal layout/positioning/transform
props are ordinary PropertyDefs appended to every built-in def at
registration (contextual inspector groups by display). Anchors
(`anchor`, `offset-x/y`) compose to CSS inset in `resolveStyle`.
M7.8 adds per-edge anchor offsets (`offset-left/right/top/bottom`), which
override the shared offset on pinned edges, plus min/max width/height props
and sizing-chip commands that edit flex sizing props.
Interactive states are `stateProps` layers exported as pseudo-class rules.
::before/::after are real child nodes of type `pseudo-before`/`pseudo-after`
(enabled from the inspector, editable in the hierarchy); renderers turn
them into `::before`/`::after` CSS rules and never emit elements for them.
Nesting is structurally free except hard parent rules on defs
(`allowedParentTypes`: li, table parts, option, figcaption) enforced in
core tree ops; pre-existing violations load with warnings (grandfathered).

M7 custom-code snippets (SPEC-0006 R22, ADR-0007): the `html-snippet` element
stores `html` (a content prop with `PropertyHint.RichHtml`) and `snippet-css`
(consumed by `resolveStyle`). Both are sanitized in `src/core/snippets.ts`
before canvas or export sees them: allowlisted tags/attributes, script-like
elements dropped with contents, no event handlers, no unsafe URL schemes or
CSS resource loads. No schema change - it is an ordinary node with string
props.

M7 deep component exposing (SPEC-0006 R21): `ComponentDef.exposedProps` entries
are either a root PropertyDef name (legacy flat key), a scoped key
(`state:hover:color`, `pseudo:before:content`, `actions`), or a deep id path
`root.<nodeId>.<property>`. Id-path storage is a format commitment: node ids are
stable across renames, so only reparenting changes a path. `ComponentInstance.
overrides` uses the same keys, and `allowChildren?: boolean` lets an instance
carry extra children after the expanded definition tree instead of being
rejected. A deep path that no longer resolves is ignored at expansion (the
override is kept, never silently applied elsewhere), so subscene edits cannot
break existing instances. Flat keys behave exactly as before.

M7 rich text (SPEC-0006 R19): inline formatting is ordinary nested phrasing
children (`strong`, `em`, `code`, `link`, `span`, ...) under any text-bearing
node. `NodeDef.inline` marks phrasing defs; `isInlineNodeType` is the shared
predicate. Mixed-content rule: a text container's content prop is the leading
run, then inline children render in document order with no block whitespace,
and non-inline children keep the ordinary block layout. Canvas, Preview and
export all use that order, so a run renders once. No schema change: runs are
`SceneNode`s and round-trip through the existing serializer; a node with no
runs serializes and renders exactly as before.

M7 typed link destinations (SPEC-0006 R1/R2): `link`/`area` nodes may carry
consumed string props `href-page-id` (a project page id) and `href-fragment`
(an anchor id without `#`). The site renderer resolves them at export to
depth-correct hrefs (`pageHref`, root-alias-safe); a set page id wins over the
legacy `href` string, a fragment alone targets the same page, and a missing
page or unmatched fragment warns and falls back. A universal `id` prop on
every built-in def emits the HTML `id` attribute when set (omitted when
empty) so fragments have targets. All additive on format v1: older files lack
the props and export unchanged.

Override resolution (mobile-first): for breakpoint B, the effective value of a property is the
value from the nearest enabled breakpoint with width <= B.width, falling back to the base.
Disabled breakpoints are skipped (overrides retained); removing a breakpoint drops its
overrides — `pruneBreakpointOverrides` (ADR-0004).

## CSS override props (reserved `css:` namespace)

`css:<declaration>` is a reserved prop-name prefix (SPEC-0011, `CSS_OVERRIDE_PREFIX` in
`src/core/css-overrides.ts`): the key is `css:` plus a canonical kebab-case CSS
declaration name, and the value is a CSS declaration value as a plain string.

```ts
props: {
  'padding': '8px',            // abstraction
  'css:padding': '4px 12px',   // typed override wins
  'css:--brand': '#7b6cf6',    // custom property, spelling kept
}
```

- Values use the ordinary `PropertyValue` string slot, so they are carried in
  `props` and `overrides[breakpointId]` exactly like any other string prop:
  breakpoint resolution, undo history, serialization and asset-free export need no
  special case. No schema change.
- Names are canonicalised (`canonicalPropertyName`); `--*` custom properties keep
  their case. Values are trimmed and must be non-empty without `;`, `{`, `}`.
- Malformed entries (bad name or value) are kept in the document but ignored by
  readers (`parseCssOverrides`), so a hand-edited file never crashes a load.
- `resolveStyle` applies overrides after PropertyDef and consumed-anchor/transform
  CSS, so they win on conflict; `custom-css` still applies last.

Owned by SPEC-0011; the helper surface is in
[INTERFACES](INTERFACES.md#css-overrides-srccorecss-overridests).

## Components

```ts
interface ComponentDef {
  id: string;
  name: string;
  description?: string;
  root: SceneNode;
  exposedProps: string[];        // property names instances may override
  slots: { name: string; label: string }[];
}
```

Definitions are project-level. Instances are nodes with `component` set; their rendered tree is
the definition with overrides and slots applied. Editing the definition updates all instances.
Exposed properties apply to the definition root node. Slot placeholders are nodes of type
`component-slot` with a `slot` prop naming the slot; instance children replace them, or the
placeholder's own children are the default content. Definitions also serialize as portable
standalone component files (`{ version: 1, component }`) for reuse across projects (ADR-0004).

## Design tokens

```ts
interface TokenGroup {
  id: string;
  name: string;                  // "Color"
  tokens: Token[];
}

interface Token {
  id: string;                    // "color/primary"
  name: string;                  // "Primary"
  value: string;                 // "#7b6cf6"
  type?: string;                 // optional CSS-ish type hint
  description?: string;
}
```

Exported as `:root { --color-primary: #7b6cf6; }`. Token ids become custom property names
(`/` -> `-`). New projects seed `DEFAULT_TOKENS` (`project.ts`, SPEC-0002):
`color/primary`, `color/background`, `color/text`, `spacing/md`, `radius/md`.

## Export mapping

| Model | Output |
| --- | --- |
| Page | `<slug>/index.html` (home: `index.html`; no '' slug ⇒ first page also emitted as `index.html`) |
| Node | HTML tag from its `NodeDef` + class `n-<page-prefix>-<id>` (home prefix `home`, nested slugs hyphenated — ids are only unique per page) |
| Base + overrides | `.n-… { ... }` + `@media (min-width: <width>px) { …diffs… }` per enabled breakpoint |
| Token | `:root` custom property in shared `styles.css` |
| Assets | `assets/<file>` verbatim; references rewritten relative to page depth |
| 404 | `404.html` = home content at root depth, title `404 — <project>` |
| Actions (M6) | `runtime.js` + per-page `<script data-page>` **only when a page has actions**; action-free sites ship zero JS |
| Pseudo/state (M6) | `.class::before/::after` and `.class:hover/:focus/:active` rules in `styles.css` (per-breakpoint diffs like base rules) |
| SEO | `robots.txt` always; `sitemap.xml` only with a valid http(s) `baseUrl`; canonical + `og:title/description/url/type` when baseUrl set (404 is `noindex`, no canonical/copy) |

## Draft storage (M4, ADR-0006)

IndexedDB database `website-builder`: `draft` store holds
`{ project, pages, assets (bytes by path), savedKey, folderName }`;
`handles` store holds the File System Access folder handle. localStorage
v2 (`website-builder:project-v2`) is a one-time migration source/mirror
(text only) — see `src/lib/draft.ts`.
