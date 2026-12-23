# TASKS

- **Status**: draft
- **Owner**: maintainer
- **Update when**: work is planned, started or finished. GitHub issues are the live source;
  this file is the readable backlog by milestone.

Legend: `[ ]` todo, `[~]` in progress, `[x]` done.

## M0 - Foundation

- [x] Scaffold Vite + React + TypeScript PWA
- [x] Documentation tree and agent setup
- [x] CI workflow (type-check, build, tests once present)
- [x] PR title check + release-please
- [x] Issue/PR templates, labels, M0 milestone
- [x] Branch protection on `main`

## M1 - Core model

- [x] Breakpoint schema + override resolution
- [x] Token model + CSS custom-property export
- [x] Page/project file schema + serialization round-trip
- [x] Component definition/instance model
- [x] Unit tests for tree ops, overrides, serialization

## M2 - Editor loop

- [x] Multi-page editor shell
- [x] Side-by-side breakpoint canvas
- [x] Override badges, counts, filter in inspector
- [x] Power-user interactions (multi-select, copy/paste, search, zoom/pan)
- [x] Broad HTML element library (39 element types)
- [x] Advanced CSS escape hatch (`custom-css`)

## M3 - Design system

- [x] Token editor UI (+ inspector token binding, starter tokens)
- [x] Component creation, instances, slots, overrides (+ subscene editing, detach)
- [x] Accessibility pass on the editor (axe gate in Vitest, tree ARIA + label fixes)
- [x] Godot-style layout props (wrap/float/position/inline/grow) + canvas resize handles

## M4 - Project IO and export

- [x] File System Access project adapter + ZIP fallback
- [x] Asset import with dedupe
- [x] Save/draft model + dirty state
- [x] Static export: pages, shared CSS, media queries, metadata

## M5 - PWA and release

- [x] Offline shell and install flow
- [x] GitHub Pages deployment verified
- [x] Performance pass
- [x] License decision + public README

## M6 - Editor completeness (SPEC-0005, milestone #7)

- [x] Infra + declare 1.0.0 (#35: org read-only tighten, ruleset bypass, version bump)
- [x] Viewport pan, aspect frame heights, rulers/grid/snap (#36)
- [x] Collapsible panels, persisted (#37)
- [x] Hybrid nesting constraints + grandfather warnings; legacy export retired (#38)
- [x] Drag suite (palette, hierarchy, canvas) + reorder controls + grouping (#39)
- [x] Universal layout surface + unit dropdowns (#40)
- [x] Positioning system: anchors, pixel drag, z-index, overflow, align, transforms (#41)
- [x] Pseudo-elements, interactive states, scoped exposing (#42)
- [x] Presets: Card, Hero, Modal, Carousel shell (#43)
- [x] Node actions + Preview mode + export runtime (#44)
- [x] Playwright e2e golden flows + closeout (#45)

## M7 - Publish-ready sites (SPEC-0006 draft, decisions pending)

- [x] M7.0 Accept SPEC-0006 (owner decisions 2026-12-18); GitHub milestone #8 + tracking issue #70 created, stray M4 #5 closed (custom-code ADR still gates M7.11)
- [~] M7.1 Export-safety parity (srcset, data: gating, navigate relativise) + head/SEO depth landed; form prop additions + publish warnings pending (M7.7)
- [x] M7.2 Bundle split back under strict budget (folded into A1; `budget:strict` green, initial JS 129.9 kB / 130 kB gzip after M7.8 + S7)
- [x] M7.3 Typed link destinations + anchor targets + destination picker (#72)
- [x] M7.4 Export site to folder (`dist-site/`, managed cleanup, ZIP fallback)
- [x] M7.5 Shared chrome (project header/footer components + per-page opt-out) + nav fields/aria
- [x] M7.6 Functional carousel (runtime index state + preset rewiring)
- [x] M7.6b Chrome preset creation (from selection) + canvas chrome composition + per-page opt-out UI
- [x] M7.7 Form provider presets (Netlify/Formspree/generic) + publish warnings (Preview form testability deferred — canvas controls stay read-only by design)
- [x] M7.8 Godot quick wins: honest eye toggle (R12), pointer-events + click-through chip (R13), Fill/Expand/Shrink-wraps chips + min/max sizes (R14), anchor per-edge offsets + 3×3 anchor grid (R15); edge-aware drag/align and breakpoint-scoped arrange
- [x] M7.9a Signals presentation (vocabulary, hierarchy badges, Connections dialog + jump/disconnect; Connect-mode drag deferred)
- [x] M7.9b Groups + `%` unique names + pointer-events (mouse_filter) + focus basics (tabindex)
- [x] M7.9c Style presets (per-element-type bundles over tokens)
- [x] M7.10 Rich text as nested inline nodes (R19) / deep component exposing (R21)
- [x] M7.11 Custom-code snippets (R22) - ADR-0007 sanitized model, not verbatim
- [x] M7.12 Playwright golden flows for M7 publish paths + docs closeout (14 flows: typed-link rename, chrome preset, print create+export, timeline scrub, form provider; caught and fixed structural props writing breakpoint overrides the exporter never sees)

## M8 - Editor layout, print & tokens (SPEC-0007 draft, decisions pending)

- [x] S1 Bottom drawer shell (tabs/sash/maximize, persisted) + bare Tokens/Assets panels + hierarchy full-height left panel
- [x] S2 `collectTokenUsages` core (incl. stateProps fix) + tests
- [x] S3 Token resource editor: searchable list, one-token inspector, where-used pane + jumps + dependency graph
- [x] S4 Print model (`kind`/`printFormat`) + parser/validator + create dialog + PageList groups + settings
- [x] S5 PrintFrame canvas (true-size, clipped, safe-area/overflow) + inspector scope note
- [x] S6 Print standalone HTML export + inline warnings
- [x] S7 Dependency graph polish (transitive blast radius via `core/token-graph.ts`, hub ranking, alias-aware delete warning; graph itself ships in S3 per Q5)

## M9 - Motion & radial layout (SPEC-0008)

- [x] A1 Bundle recovery to strict budget (JS ≤130 kB gzip; prerequisite)
- [x] A2 Radial container def/props + shared placement + canvas/export + arrange-as-radial
- [x] A3 Animation model + parser + sampling core + unit tests
- [x] A4 Timeline editor (drawer Animation tab, transport/scrub/keyframes)
- [x] A5 CSS keyframe export + reduced-motion override
- [x] A6 `play-animation` action kind (WAAPI runtime) + Preview parity
- [x] A7 Inspector Animate affordances
- [x] A8 Final styling pass (editor chrome polish; README/hero screenshots refreshed 2026-12-21)

## Deferred after M9 (descoped at programme closeout — see ROADMAP)

- [ ] Connect-mode drag-to-wire (descoped: dialog + badges cover it)
- [ ] Custom-code snippets (deferred, ADR-gated future candidate)
- [x] CMS collections / data-driven pages (M10 v1, SPEC-0009: typed fields/items, template-page expansion at export, bind-field bindings, settings editor; listing pages/relations deferred)
- [x] Deep component exposing + nested-node rich-text editing (shipped in M7.10)
- [x] README screenshot refresh (current drawer/hierarchy layout, 2026-12-21)
