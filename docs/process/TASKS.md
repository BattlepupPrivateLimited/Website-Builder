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
