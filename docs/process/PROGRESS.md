# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M1 Core model - implemented on `feat/m1-core-model`, PR pending
- **State**: SPEC-0001 delivered in `src/core` (breakpoints + mobile-first overrides, tokens,
  versioned project/page format, components with slots), Vitest unit tests in place.
  Milestone #2 and tickets #5-#9 created. Editor UI still runs on the legacy single document.

## Done

- Vite 8 + React 19 + TypeScript scaffold.
- PWA manifest/service worker and GitHub Pages workflow.
- Editor shell: hierarchy, palette, inspector, canvas, undo/redo, autosave.
- Godot-style property contract (`PropertyDef`, hints, usage flags).
- Two renderers sharing style resolution (React canvas, HTML export).
- Docs tree with ADRs, specs, glossary and agent entry point.
- Four project subagents, `/grill-me` command, Matt Pocock skills (locked) and eight design skills.
- M1 core model (SPEC-0001): breakpoints/overrides, token model + CSS export, versioned
  project/page/component formats with fixture round-trips, components with slots/expansion;
  65 Vitest unit tests.
- CI (build + Conventional PR title), release-please, issue forms, PR template.
- Labels, `M0 - Foundation` milestone, and a `main` ruleset requiring PR + green checks.

## Next

1. Merge the M1 core PR; close tickets #5-#9 and milestone #2.
2. Start M2: multi-page editor shell wired to `ProjectFile`/`PageFile`, side-by-side
   breakpoint canvas using `resolveEffectiveProps`.

## Blocked / open

- Component/state-store choice (ADR needed).
- ZIP implementation choice.
- License decision.
- Exact broad element list.
