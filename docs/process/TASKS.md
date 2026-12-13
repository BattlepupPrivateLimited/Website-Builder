# TASKS

- **Status**: draft
- **Owner**: maintainer
- **Update when**: work is planned, started or finished. GitHub issues are the live source;
  this file is the readable backlog by milestone.

Legend: `[ ]` todo, `[~]` in progress, `[x]` done.

## M0 - Foundation

- [x] Scaffold Vite + React + TypeScript PWA
- [x] Documentation tree and agent setup
- [ ] CI workflow (type-check, build, tests once present)
- [ ] PR title check + release-please
- [ ] Issue/PR templates, labels, M0 milestone
- [ ] Branch protection on `main`

## M1 - Core model

- [ ] Breakpoint schema + override resolution
- [ ] Token model + CSS custom-property export
- [ ] Page/project file schema + serialization round-trip
- [ ] Component definition/instance model
- [ ] Unit tests for tree ops, overrides, serialization

## M2 - Editor loop

- [ ] Multi-page editor shell
- [ ] Side-by-side breakpoint canvas
- [ ] Override badges, counts, filter in inspector
- [ ] Power-user interactions (multi-select, copy/paste, search, zoom/pan)
- [ ] Broad HTML element library
- [ ] Advanced CSS escape hatch

## M3 - Design system

- [ ] Token editor UI
- [ ] Component creation, instances, slots, overrides
- [ ] Accessibility pass on the editor

## M4 - Project IO and export

- [ ] File System Access project adapter + ZIP fallback
- [ ] Asset import with dedupe
- [ ] Save/draft model + dirty state
- [ ] Static export: pages, shared CSS, media queries, metadata

## M5 - PWA and release

- [ ] Offline shell and install flow
- [ ] GitHub Pages deployment verified
- [ ] Performance pass
- [ ] License decision + public README
