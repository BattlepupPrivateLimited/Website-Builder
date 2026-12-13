# SPEC-0001: Core scene model

- **Status**: implemented
- **Owner**: programmer
- **Milestone**: M1 Core model
- **Issues**: #5, #6, #7, #8, #9
- **Supersedes / superseded by**: none

## Summary

Formalize the scene model beyond the scaffold: breakpoints with cascading overrides, design
tokens, multi-page projects, and reusable components with slots. This is the data layer every
editor feature depends on.

## Goals

- One page tree that renders correctly at every enabled breakpoint.
- Shared tokens across pages.
- Component instances that stay linked to their definition.
- A versioned, human-readable project format.

## Non-goals

- The editor UI for these features (M2/M3).
- Project folder IO and export (M4).

## Requirements

1. (M) A node stores base props and per-breakpoint overrides.
2. (M) Effective value resolves to the nearest smaller-or-equal enabled breakpoint, then base.
3. (M) Breakpoints are editable, ordered by width, and can be disabled.
4. (M) Tokens are grouped custom properties; values may be raw or token references.
5. (M) A project holds multiple pages with metadata and a shared token set.
6. (M) Components have exposed properties and named slots; instances may override them.
7. (M) Project and page files round-trip without data loss and reject unknown versions.
8. (M) All core operations are immutable and framework-free.

## Interface

See `DATA_MODEL.md` and `INTERFACES.md`. Override cascade is recorded in ADR-0003.

## Acceptance criteria

- [x] Unit tests cover override resolution including disabled breakpoints.
- [x] A fixture project serializes and deserializes identically.
- [x] Editing a component definition updates linked instance output.
- [x] `npm run build` passes.

## Resolved questions (ADR-0004)

- Breakpoint removal drops its overrides (disabling retains them).
- Components live in `project.json` v1 and in portable standalone component files for
  cross-project reuse.
- Draft storage backend deferred to M4 (project IO).
