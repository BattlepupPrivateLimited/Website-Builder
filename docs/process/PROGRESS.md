# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M0 Foundation
- **State**: scaffold landed (PR #1). Documentation, agents, skills and the property model docs
  are being added (PR #2). CI and release tooling follow (PR #3).

## Done

- Vite 8 + React 19 + TypeScript scaffold.
- PWA manifest/service worker and GitHub Pages workflow.
- Editor shell: hierarchy, palette, inspector, canvas, undo/redo, autosave.
- Godot-style property contract (`PropertyDef`, hints, usage flags).
- Two renderers sharing style resolution (React canvas, HTML export).
- Smoke-tested in the browser with no console errors.

## Next

1. CI + release-please + GitHub templates (M0).
2. Branch protection and M0 milestone.
3. SPEC-0001 implementation: breakpoints, overrides, tokens, project format.

## Blocked / open

- Component/state-store choice (ADR needed).
- ZIP implementation choice.
- License decision.
- Exact broad element list.
