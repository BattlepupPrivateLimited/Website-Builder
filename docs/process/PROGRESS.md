# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M2 Editor loop - complete (milestone #3, tickets #12-#17; exit criteria
  met: a designer can build and edit a page at all breakpoints without touching code).
- **State**: all M2 slices merged (#18-#22). Next milestone: M3 Design system (token
  editor UI, component creation/instances/slots, editor accessibility pass).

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
- CI (build + Conventional PR title), release-please, issue forms, PR template.
- Labels, `M0 - Foundation` milestone, and a `main` ruleset requiring PR + green checks.

## Next

1. M3: token editor UI.
2. M3: component creation, instances, slots, overrides.
3. M3: accessibility pass on the editor.

## Blocked / open

- Component/state-store choice (ADR needed).
- ZIP implementation choice.
- License decision.
