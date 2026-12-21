# ROADMAP

- **Status**: draft
- **Owner**: user (product), maintainer (milestones)
- **Update when**: a phase starts, ends or changes scope.

No dates - phases ship when their exit criteria are met. Each phase maps to a GitHub
milestone of the same name.

## M0 - Foundation

Docs, agent setup, conventions, CI, templates, milestone structure.

**Exit:** docs tree exists, PR workflow enforced, CI green on `main`.

## M1 - Core model

Breakpoints and cascading overrides, tokens, node schema, project/page file format, pure
document operations, unit tests.

**Exit:** core module tests cover tree ops, override resolution and serialization.

## M2 - Editor loop

Multi-page editor, hierarchy, inspector with override badges, live canvas, undo/redo,
power-user interactions, broad element library.

**Exit:** a designer can build and edit a page at all breakpoints without touching code.

## M3 - Design system

Token editor, components with slots and overrides, design-system docs, WCAG pass on the editor.
Implemented per SPEC-0002, including subscene editing for definitions, Godot-style layout
props (wrap/float/position/inline/grow) and canvas resize handles.

**Exit:** components and tokens usable across pages; axe reports no serious issues.

Planned follow-up (not M3): drag-to-move/reparent on the canvas.

## M4 - Project IO and export

File System Access project folder, ZIP fallback, asset import, save/draft model, static export
with shared CSS and media queries, page metadata.
Implemented per SPEC-0003 (ADR-0006): IndexedDB draft, asset manifest in
project.json v1, per-page-prefixed shared-CSS classes, 404/sitemap/robots.

**Exit:** open a folder, build a site, export it, and it renders correctly standalone.

## M5 - PWA and release

Offline shell, install flow, GitHub Pages deploy, performance pass, public README and license
decision. Implemented per SPEC-0004: prompt-mode SW updates with a reload toast, Toolbar
install flow, bundle budget + warn-only LHCI, proprietary license (UNLICENSED).

**Exit:** installable PWA deployed from `main`, Lighthouse targets met.

## M6 - Editor completeness

Viewport (pan/aspect heights/rulers), collapsible panels, drag suite with hard
nesting constraints (hybrid), universal CSS layout surface, positioning system,
::before/::after + interactive states, preset components, node actions with
export runtime, Playwright e2e, 1.0 declaration. Specced per SPEC-0005
(grilled R1–R6), tickets #35–#45 under milestone #7. **Implemented** (all
tickets #35–#45): 255 Vitest tests + 7 Playwright golden flows green,
`npm run build` green, bundle within budget; version declared 1.0.0.

**Exit:** designer builds, drags, previews interactions and exports a working
interactive page without code; e2e golden flows green. — Met.

## M7 - Publish-ready sites (proposed, SPEC-0006 draft)

Typed link destinations + anchor targets, shared page chrome and nav derived
from pages, publish-ready static-host forms, export-to-folder, SEO/head depth,
export-safety parity (srcset/scheme gating), a functional carousel, bundle
budget recovery, and the top Godot-parity workflows (pointer events, container
sizing vocabulary, per-edge anchor offsets, signals Connect mode, groups/`%`
unique names, style presets, rich text, focus basics). Custom-code snippets
gated on a security ADR; CMS collections deferred to an M8 candidate.

**Exit:** a multi-page site with shared chrome, working links/anchors/forms and
a functional carousel exports to a folder and renders correctly standalone on
any static host; e2e golden flows cover the publish paths. — Owner decisions
confirmed 2026-12-18 (links first tranche); GitHub milestone #8, issue #70.
— Met (#121, 2026-12-20).

## M8 - Editor layout, print & tokens (proposed, SPEC-0007 draft)

Godot-style bottom drawer for tokens/assets (hierarchy owns the left panel),
print designs as single-layout A4/Letter/custom HTML sheets, and a
resource-style token editor with a where-used dependency map. Researched
against Godot 4, Figma variables and MDN Paged Media; decisions pending.

**Exit:** tokens/assets edited in the bottom drawer; a flyer builds on a
true-size clipped A4 sheet and exports as one print-true HTML file; every
token shows its usages and jumps to them. — Met (#119/#117, 2026-12-20; GitHub milestone #9 closed at programme closeout).

## M9 - Motion & radial layout (proposed, SPEC-0008)

Radial container layout, animation clips with a timeline editor in the
bottom drawer (CSS-first export, reduced-motion safe), bundle-budget
recovery, and a final editor styling pass on finished shapes.

**Exit:** children arrange on a ring identically in canvas and export; a
clip scrubs, plays and loops in the timeline and exports as `@keyframes`
with a reduced-motion override. — Met (A1–A8 through #121 + final styling pass, 2026-12-20; GitHub milestone
#10 closed at programme closeout).

## Deferred after M9 (explicitly descoped / future candidates)

Decided at programme closeout (2026-12-20); none block the M7–M9 exits above.

- **Connect-mode drag-to-wire** (signals G4 remainder): descoped — the
  Connections dialog, hierarchy ⚡ badges and inspector pickers cover
  discoverability; revisit only if wiring friction is reported.
- **Custom code snippets** (SPEC-0006 R22): future candidate, still gated
  on its own security ADR before any field exists.
- **CMS collections** (data-driven pages): **implemented (M10 v1,
  SPEC-0009)** — typed fields/items, template pages generating one page per
  item at export, `bind-field` node bindings, settings editor. Listing
  pages, relations and Markdown fields remain future candidates.
- **Deep component exposing + nested-node rich-text editing**: future
  candidates. Today: root exposing + slots, and inline formatting via
  manually nested phrasing nodes (Strong/Em/Link…) in the hierarchy.
- **M7.8 Godot quick wins (R12–R15) + S7 graph polish**: shipped 2026-12-21
  (honest eye copy, pointer-events click-through, sizing chips/min-max sizes,
  anchor per-edge offsets + grid, token transitive blast radius + hub ranking).
- **README screenshot refresh**: completed 2026-12-21 (current drawer/hierarchy layout).
