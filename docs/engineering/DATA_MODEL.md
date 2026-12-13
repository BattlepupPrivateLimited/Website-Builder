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
    language: string; // "en"
  };
  breakpoints: Breakpoint[];      // sorted ascending by width
  canvasRatios: CanvasRatio[];
  tokens: TokenGroup[];
  components: ComponentDef[];
  pages: PageEntry[];            // order = navigation order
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

## Page file - `pages/<slug>.json`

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
}

interface ComponentInstance {
  componentId: string;
  overrides?: Record<string, PropertyValue>; // exposed definition properties
  slots?: Record<string, SceneNode[]>;        // slot name -> children
}
```

Override resolution (mobile-first): for breakpoint B, the effective value of a property is the
value from the nearest enabled breakpoint with width <= B.width, falling back to the base.
Disabled breakpoints are skipped (overrides retained); removing a breakpoint drops its
overrides — `pruneBreakpointOverrides` (ADR-0004).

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
| Page | `<slug>/index.html` (home: `index.html`) |
| Node | HTML tag from its `NodeDef` + class `n-<id>` |
| Base + overrides | `.n-<id> { ... }` + `@media (min-width: <width>px) { ... }` |
| Token | `:root` custom property |
| Assets | `assets/<original-name>` (suffix on collision) |

## Open questions

- Asset manifest for collision/dedupe bookkeeping.
- Draft storage schema (IndexedDB vs localStorage) — deferred to M4 (ADR-0004).
