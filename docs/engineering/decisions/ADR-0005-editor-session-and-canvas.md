# ADR-0005: Editor session snapshots, project autosave, breakpoint frame strip

- **Status**: Accepted
- **Date**: 2026-12-14

## Context

M2 needs a multi-page editor whose undo, page switching and breakpoint editing share one
state model, plus a canvas showing all breakpoints at once (ADR-0003). The pre-M2 editor
held a single legacy `BuilderDocument` in React state with a `History` stack.

## Decision

- **Pure editor session in core** (`src/core/session.ts`): undoable content is a
  `History<EditorSnapshot>` where a snapshot is `{ project, pages }`. Active page,
  active breakpoint and selection are ephemeral UI state outside the history, so
  switching pages is not an undoable edit. Commands take a session and return a new
  session; no-op edits do not grow history, and selection is pruned when nodes vanish.
- **Autosave migrates to a project key**: the editor persists `{ project, pages }` under
  `website-builder:project-v2` and validates it through the v1 parsers on load. With no
  v2 data, the legacy single document is migrated to a one-page project
  (`migrateLegacyDocument`). The legacy key is left untouched as a fallback.
- **Canvas is a horizontal frame strip**: one frame per enabled breakpoint at its real
  width, ascending, each rendered with `effectivePropsByNodeId` for that breakpoint and
  the project's token CSS injected. Selection is shared across frames; frame headers set
  the active breakpoint. Project token `:root` variables are injected globally in the
  editor document for now (token names are project-owned).

## Consequences

- One undo stack crosses pages and structural edits; page switches are not undoable.
- Save/Load/Export buttons still round-trip the active page through the legacy document
  format until M4 project IO replaces them.
- Inspector editing still writes base props; per-breakpoint override editing with badges
  is the next M2 slice (#14).
