# SPEC-0002: M3 design system

- **Status**: implemented
- **Owner**: programmer
- **Milestone**: M3 - Design system
- **Issues**: (milestone #4 planning; decisions from grilling session recorded below)
- **Supersedes / superseded by**: —

## Summary

M3 makes tokens and components usable across pages in the editor: a token
editor with inspector token binding, components authored both by capturing a
page selection and in a dedicated subscene editing view, Godot-style layout
props, canvas resize handles, and an axe accessibility gate. The shared
definition, settled before implementation: **a component is a reusable
subscene — exactly one named root node with a subtree, defined once per
project; pages hold linked instances; instances override the root's exposed
properties and fill declared slots; editing the definition updates every
instance; several top-level elements go inside a container root.**

## Goals

- Tokens creatable/editable/deletable in the editor and bindable from any
  string/color/CssLength property (REQ 3.1, 3.3).
- Components creatable from a selection or blank, inserted as linked
  instances on any page, with exposed-prop overrides and slot content
  editing (REQ 3.4).
- Subscene editing: a page-like view over a definition root whose edits
  commit live into the same undo history.
- Editor accessibility verified by axe: zero serious/critical violations.

## Non-goals

- M4 scope: project-folder IO (FSA/ZIP), asset import, full multi-page
  static export. The existing single-file export only gains instance
  expansion + inlined token CSS so M3 features don't export broken.
- Canvas drag-to-move/reparent and ruler/guide editing (planned follow-up).
- Multi-root components; token id renaming; light/dark token modes.

## Requirements

1. (M) Token editor section in the left panel: groups (existing or new),
   name/value/type/description editing, inline validation errors from core,
   delete warns with the live TokenRef count.
2. (M) Token ids are immutable after creation (shown read-only); renaming
   would silently break TokenRefs.
3. (M) Inspector Raw/Token picker on string/color/CssLength fields; number,
   enum and boolean fields stay raw-only. Detaching converts to the token's
   current value.
4. (M) New projects seed a starter token set (`color/primary`,
   `color/background`, `color/text`, `spacing/md`, `radius/md`).
5. (M) "Create component from selection" captures the subtree as a
   definition (name + exposed root-prop checkboxes, none pre-ticked; slots
   auto-declared from `component-slot` placeholders) and replaces the
   selection with a linked instance, as one undo step.
6. (M) "New blank component" creates a Stack-root definition and opens its
   subscene.
7. (M) Subscene view: one component at a time, banner + Back button; canvas,
   hierarchy, palette and inspector target the definition root; edits
   live-commit to `project.components` via session project commands;
   declared slots auto-sync from placeholders after every commit; duplicate
   placeholder names surface as a panel error.
8. (M) Components panel: rename, exposed-prop toggles (un-exposing strips
   that override from every instance project-wide), insert instance,
   open subscene, delete — blocked while instances exist (cross-page count).
9. (M) Instance inspector: exposed-prop fields bound to instance overrides,
   per-slot child list (select via hierarchy too), add heading/paragraph/
   stack, remove child, clear-to-default, detach to plain nodes, delete.
10. (M) Canvas expands instances per breakpoint; clicking expanded content
    selects the instance; slot-supplied nodes stay individually selectable.
    Missing definitions render a placeholder instead of blanking the canvas.
11. (M) Palette gains a `component-slot` "Slot" element (Components
    category); `component` instances are inserted from the panel, never
    the palette.
12. (S) Labelled layout props via `shared.ts`: `flex-wrap`, `float`,
    `position`, inline/inline-block display options, `flex-grow`
    (HFlow = row Stack + Wrap).
13. (S) Canvas resize handles (right/bottom edges + corner) on the selected
    node: local preview, one history entry on release; on instances only
    for exposed width/height. Pointer-only (aria-hidden, unfocusable);
    inspector fields are the keyboard path.
14. (M) axe-core gate in Vitest: zero serious/critical violations across the
    editor chrome including M3 panels; findings fixed (tree ARIA, range
    labels), contrast/manual keyboard pass documented.

## Interface

- Session: `applyToProject`, `replaceProject`, `applyToSnapshot`
  (`src/core/session.ts`).
- Tokens: `countTokenRefs`, `DEFAULT_TOKENS` in `createProject`.
- Components: `slotsFromRoot`, `syncSlotsFromRoot`,
  `createComponentDefFromNode`, `detachInstance`, `findInstances`,
  `removeInstanceOverrides` (`src/core/components.ts`).
- Export: `exportDocumentToHtml(doc, { tokens, components })` expands
  instances and inlines `tokensToCss`.
- UI: `TokenPanel`, `ComponentsPanel`, `ComponentInspector`, token picker
  in `InspectorField`, subscene context + resize handles in `App`/`Viewport`.
  Details in `INTERFACES.md`, patterns in `DESIGN_SYSTEM.md`.

## Acceptance criteria

- [x] Create a token, bind a property to it, see `var(--…)` on the canvas
      and the token value from every page's frame.
- [x] Capture a selected stack as a component; insert instances on a second
      page; edit the definition in its subscene and see both instances
      update; override an exposed prop and fill a slot on one instance only.
- [x] Delete of a definition is blocked with its instance count; detach
      produces editable plain nodes.
- [x] Dragging a resize handle changes width/height as one undo step.
- [x] `npm run test` (incl. axe gate, 0 serious/critical) and
      `npm run build` pass.

## Open questions

- Drag-to-move/reparent on canvas and in hierarchy: planned follow-up
  milestone (core `moveNode` exists; no UI yet).
- Deep per-internal-node editing of expanded instances on canvas: deferred;
  subscene + detach cover authoring in M3.
- Playwright e2e axe run: still future work (TESTING.md); Vitest/jsdom axe
  is the M3 gate, contrast audited manually.

## Implementation notes

Decisions were grilled with the user before coding (14 rounds: scope,
token UX/binding, component definition and authoring paths, subscene
mechanics, resize/a11y treatment, layout bundle, starter tokens). Sequencing:
core session/token/component helpers → element library additions → export →
inspector token picker → panels → Viewport expansion/resize → App subscene
wiring → styles → tests (core, panels, App smoke, axe) → docs.
