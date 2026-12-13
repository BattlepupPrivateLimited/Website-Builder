# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M1 Core model - complete (merged in #10; tickets #5-#9 closed)
- **State**: SPEC-0001 delivered in `src/core` (breakpoints + mobile-first overrides, tokens,
  versioned project/page format, components with slots), verified on a clean `npm ci` from
  `main` (65 tests + build pass). Editor UI still runs on the legacy single document; M2
  wires the project model into the editor.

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

1. Start M2: multi-page editor shell wired to `ProjectFile`/`PageFile`, side-by-side
   breakpoint canvas using `resolveEffectiveProps`.
2. Create the M2 milestone and tickets from `TASKS.md`; split `src/ui/App.tsx` editor
   state into a session/store (see `KNOWN_ISSUES.md`).

## Blocked / open

- Component/state-store choice (ADR needed).
- ZIP implementation choice.
- License decision.
- Exact broad element list.
