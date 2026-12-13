# ADR-0001: Record architecture decisions

- **Status**: Accepted
- **Date**: 2026-12-14

## Context

The builder has many interacting choices (scene model, responsive overrides, file format,
export). Agents and people need durable, findable reasons, not just code.

## Decision

Record significant decisions as numbered ADRs in `docs/engineering/decisions/`, indexed in
`docs/DECISIONS.md`. ADRs are immutable once accepted; changes are new ADRs that supersede
old ones. GitHub Issues track the work; ADRs keep the why.

## Consequences

- Every architectural PR links an ADR when it changes a decision.
- The index is the entry point; specs and architecture docs link to ADRs.
- Slight writing overhead, much better continuity across agents and sessions.
