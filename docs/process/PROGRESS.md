# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M0 Foundation - complete
- **State**: scaffold, documentation, agents/skills, CI, templates, labels, milestone and
  branch protection are in place. GitHub Pages is enabled (Source: GitHub Actions); the deploy
  workflow publishes on every push to `main`.

## Done

- Vite 8 + React 19 + TypeScript scaffold.
- PWA manifest/service worker and GitHub Pages workflow.
- Editor shell: hierarchy, palette, inspector, canvas, undo/redo, autosave.
- Godot-style property contract (`PropertyDef`, hints, usage flags).
- Two renderers sharing style resolution (React canvas, HTML export).
- Docs tree with ADRs, specs, glossary and agent entry point.
- Four project subagents, `/grill-me` command, Matt Pocock skills (locked) and eight design skills.
- CI (build + Conventional PR title), release-please, issue forms, PR template.
- Labels, `M0 - Foundation` milestone, and a `main` ruleset requiring PR + green checks.

## Next

1. Start M1: SPEC-0001 core scene model (breakpoints, overrides, tokens, project format).
2. Create M1 milestone and tickets from `TASKS.md`.
3. Implement the pure core with unit tests before the editor UI.

## Blocked / open

- Component/state-store choice (ADR needed).
- ZIP implementation choice.
- License decision.
- Exact broad element list.
