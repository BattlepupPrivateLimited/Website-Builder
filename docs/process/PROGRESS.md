# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M2 Editor loop - in progress (milestone #3, tickets #12-#17)
- **State**: session/canvas (#18), inspector overrides (#19) and power-user interactions
  (#20) merged. Broad element library (#16) and Advanced CSS (#17) implemented on the
  stacked branches `feat/m2-element-library` / `feat/m2-advanced-css`, awaiting merge.
  Next after those merge: M2 close-out.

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
- CI (build + Conventional PR title), release-please, issue forms, PR template.
- Labels, `M0 - Foundation` milestone, and a `main` ruleset requiring PR + green checks.

## Next

1. Merge the element library (#16) and Advanced CSS (#17) slices.
2. M2 close-out: verify exit criteria, flip TASKS, close milestone #3.

## Blocked / open

- Component/state-store choice (ADR needed).
- ZIP implementation choice.
- License decision.
