# DECISIONS

- **Status**: accepted
- **Owner**: programmer
- **Update when**: an ADR is added or superseded.

Architecture Decision Records live in `engineering/decisions/`. Accepted ADRs are immutable:
supersede them with a new record instead of rewriting history.

| ADR | Title | Status |
| --- | --- | --- |
| [0001](engineering/decisions/ADR-0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](engineering/decisions/ADR-0002-property-descriptors-as-single-contract.md) | Property descriptors are the single contract | Accepted |
| [0003](engineering/decisions/ADR-0003-breakpoint-overrides-cascade-mobile-first.md) | Breakpoint overrides cascade mobile-first | Accepted |
| [0004](engineering/decisions/ADR-0004-breakpoint-removal-and-component-storage.md) | Breakpoint removal drops overrides; components are portable | Accepted |
| [0005](engineering/decisions/ADR-0005-editor-session-and-canvas.md) | Editor session snapshots, project autosave, breakpoint frame strip | Accepted |
| [0006](engineering/decisions/ADR-0006-project-io-draft-and-assets.md) | Project IO, IndexedDB draft, and the asset manifest | Accepted |
| [0007](engineering/decisions/ADR-0007-custom-code-snippets.md) | Custom-code snippets are sanitized, never verbatim | Accepted |

## Format

Each ADR uses: Status, Context, Decision, Consequences. New files are named
`ADR-NNNN-short-title.md`, numbered sequentially.
