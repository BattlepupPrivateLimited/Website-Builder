# ADR-0004: Breakpoint removal drops overrides; components are portable

- **Status**: Accepted
- **Date**: 2026-12-14

## Context

SPEC-0001 left three questions open: what happens to overrides when a breakpoint is removed,
where component definitions live, and which backend stores the browser draft. A component
reuse goal also emerged: a component made in one project should be reusable in another.

## Decision

- **Removing a breakpoint drops its overrides.** Resolution already skips disabled
  breakpoints, so removal is the destructive counterpart: `pruneBreakpointOverrides` deletes
  every override stored under the removed id across the tree (including slot children).
  Disabling (non-destructive, overrides retained) remains the way to temporarily hide one.
- **Components live in `project.json` v1, and are portable as standalone files.** The
  canonical in-memory/project form is `ProjectFile.components`. The same definition also
  serializes as a versioned standalone component file (`{ version: 1, component }`, see
  `serializeComponentFile`), which can be copied into another project and added with
  `addComponentDef`. Definitions are pure data referencing only token ids, so they carry
  across projects unchanged. A future `components/*.json` folder layout (M4 IO) can adopt
  the standalone file as its per-component format without changing the model.
- **Draft storage is deferred to M4.** M1 core is pure model + serialization; the
  `DraftStore` adapter decision (IndexedDB vs localStorage) is made with project IO.

## Consequences

- Removal loses data by design; the editor should confirm before removing a breakpoint
  that carries overrides (M2/M3 UI).
- Cross-project reuse works today at the data layer; import/export UI arrives with M3/M4.
- ADR-0003's cascade decision is unchanged; only its open removal-policy consequence is
  resolved here.
