# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M2 Editor loop - in progress (milestone #3, tickets #12-#17)
- **State**: session/canvas slice merged (#18). Inspector slice on
  `feat/m2-inspector-overrides`: scope selector (Base/breakpoint), effective values with
  source badges, per-breakpoint override count chips, overrides-only filter, override
  editing and reset. Next: power-user interactions (#15).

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

1. Merge the inspector overrides slice; close ticket #14.
2. Power-user interactions (#15): multi-select, copy/paste, hierarchy search, zoom/pan.
3. Then broad element library (#16) and Advanced CSS escape hatch (#17).

## Blocked / open

- Component/state-store choice (ADR needed).
- ZIP implementation choice.
- License decision.
- Exact broad element list.
