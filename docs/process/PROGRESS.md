# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M2 Editor loop - in progress (milestone #3, tickets #12-#17)
- **State**: first slice on `feat/m2-session-canvas`: pure `EditorSession` with project
  snapshot history, multi-page shell (page list/switch/add), side-by-side breakpoint
  frame strip rendering cascaded effective props, and v2 project autosave with legacy
  migration (ADR-0005). Inspector still edits base props; override badges are next (#14).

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

1. Merge the M2 session/canvas slice; close tickets #12-#13.
2. Inspector override badges, counts and filter (#14): editing at the active breakpoint
   writes overrides via `updatePropertyOverride`.
3. Then power-user interactions (#15), broad element library (#16), Advanced CSS (#17).

## Blocked / open

- Component/state-store choice (ADR needed).
- ZIP implementation choice.
- License decision.
- Exact broad element list.
