# ARCHITECTURE

- **Status**: draft
- **Owner**: programmer
- **Update when**: a module boundary or data flow changes.

## Shape

A local-first single-page app. No server. Three concentric layers:

```
UI (React)          src/ui, src/styles
  |  reads/writes through commands
Editor state        selection, history, project session
  |
Core model          src/core, src/elements, src/render   (pure TS, no React)
  |
Platform adapters   File System Access, localStorage, service worker
```

## Modules

### Core (`src/core`) - pure, framework-free

- `types.ts` - `PropertyDef`, `NodeDef`, `SceneNode`, `BuilderDocument`, `ProjectFile`,
  `PageFile`, tokens, components, breakpoints, hints, usage flags.
- `registry.ts` - node-type registry.
- `properties.ts` - property helpers, enum/range parsing.
- `document.ts` - immutable tree operations (insert, remove, move, update; includes slot children).
- `breakpoints.ts` - breakpoint list ops + mobile-first override resolution.
- `tokens.ts` - token lookup/upsert, `TokenRef` formatting, `:root` CSS export.
- `components.ts` - component definitions/instances, slot filling, expansion.
- `project.ts` - project/page factories with documented defaults; legacy migration.
- `session.ts` - editor session: snapshot history + ephemeral UI state (ADR-0005).
- `history.ts` - undo/redo stack.
- `serialize.ts` - versioned project/page/component/document JSON round-trips.

### Elements (`src/elements`)

Artist-facing node definitions. Each owns its HTML tag, base styles, property list and
defaults. `shared.ts` holds reusable property bundles (plus attribute helpers for
string/boolean HTML attributes). Coverage spans semantic landmarks, layout, text and
lists, media, actions, forms and tables — all expressed through `PropertyDef` only.

### Render (`src/render`)

- `style.ts` - resolves properties to CSS declarations, attributes and text content.
- `html.ts` - static HTML export.

Two renderers share the same resolution: React (`NodeView`) for the live canvas, string HTML
for export.

### UI (`src/ui`)

Editor shell: toolbar, palette, page list, hierarchy, inspector, viewport, node renderer.
Holds the `EditorSession` returned by core commands; never re-implements property logic.
M3 adds the token editor, components panel + instance inspector, subscene editing
context (definition root targeted instead of the active page) and canvas resize
handles in `Viewport` (instances expanded per breakpoint before rendering).

### Platform (to build)

Project folder adapter (FSA + ZIP), draft storage, asset handling, PWA registration.

## Data flow

1. UI dispatches a command (`updateProperty`, `addChildNode`, ...).
2. The editor commits a new immutable document into history.
3. Renderers resolve nodes through the registry and property contract.
4. Autosave writes a draft; explicit save writes the project folder.

## Deep-module rules

- The property contract is the single seam: inspector, renderer and serializer all consume it.
- Core functions take data and return data - no DOM, no storage, no React.
- UI reaches the model through a small command surface, not by mutating nodes.
- Platform capabilities sit behind adapters so the core stays testable in Node.

## Current state

M1 core model implemented and unit-tested (breakpoints/overrides, tokens, project/page
format, components). M2 complete: multi-page shell, side-by-side breakpoint canvas,
inspector override badges/editing, power-user interactions. M3 complete (SPEC-0002):
token editor + inspector binding, components with subscene editing/slots/overrides,
layout prop bundle, resize handles, axe gate; project-folder IO lands in M4.
See `PROGRESS.md`.
