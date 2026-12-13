# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M4 Project IO and export (GitHub milestone #5) - not started.
  File System Access project adapter + ZIP fallback, asset import, save/draft
  model, static export with shared CSS.
- **State**: M3 merged (#24, squash `33399b6`); GitHub milestone #4 closed.
  M0 (#1) closed 2026-12-14 after audit found it open with zero issues - its
  exit criteria (docs tree, PR ruleset, CI green on `main`) were already met.
  M5 milestone #6 created open. 157 Vitest tests (17 files) at M3 close.

## Done

- Vite 8 + React 19 + TypeScript scaffold.
- PWA manifest/service worker and GitHub Pages workflow.
- Editor shell: hierarchy, palette, inspector, canvas, undo/redo, autosave.
- Godot-style property contract (`PropertyDef`, hints, usage flags).
- Two renderers sharing style resolution (React canvas, HTML export).
- Docs tree with ADRs, specs, glossary and agent entry point.
- Four project subagents, `/grill-me` command, Matt Pocock skills (locked) and eight design skills.
- M1 core model (SPEC-0001, #10): breakpoints/overrides, token model + CSS export, versioned
  project/page/component formats with fixture round-trips, components with slots/expansion;
  65 Vitest unit tests. Milestone #2 and tickets #5-#9 closed.
- M2 editor loop (#18-#22): multi-page shell, side-by-side breakpoint canvas, inspector
  override badges/counts/filter, power-user interactions (multi-select, copy/paste,
  hierarchy search, zoom/pan), broad element library (39 types), Advanced `custom-css`
  escape hatch; 129 Vitest tests. Milestone #3 and tickets #12-#17 closed.
- M3 design system (SPEC-0002, #24): token editor panel +
  inspector Raw/Token binding + starter tokens, components (create-from-selection,
  blank subscenes, linked instances, exposed overrides, slot editing, detach),
  Godot-style layout props (wrap/float/position/inline/grow), canvas resize handles,
  instance expansion in canvas + minimal HTML export, axe-core accessibility gate
  (0 serious/critical; hierarchy tree ARIA and range-label fixes). Milestone #4 closed.
- Flat dark editor theme (#24, owner request): solid neutral surfaces, 1px borders,
  2px corners, solid violet accent; no gradients/translucency/shadows in chrome;
  PWA icons/favicon regenerated flat. Rules in `DESIGN_SYSTEM.md`.
- GitHub housekeeping (2026-12-14, maintainer audit): M0 milestone #1 closed (had
  zero issues, so never auto-closed), M3/M4/M5 milestones #4/#5/#6 created, `area/io`
  label added. Release workflow still red on every `main` push until a repo admin
  enables "Allow GitHub Actions to create and approve pull requests".
- CI (build + Conventional PR title), release-please, issue forms, PR template.
- Labels, `M0 - Foundation` milestone, and a `main` ruleset requiring PR + green checks.

## Next

1. M4: File System Access project adapter + ZIP fallback.
2. M4: asset import, save/draft model, static export with shared CSS.
3. Follow-up: canvas drag-to-move/reparent (core `moveNode` exists, no UI yet).

## Blocked / open

- Component/state-store choice (ADR needed).
- ZIP implementation choice.
- License decision.
