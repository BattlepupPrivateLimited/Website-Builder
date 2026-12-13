# ADR-0002: Property descriptors are the single contract

- **Status**: Accepted
- **Date**: 2026-12-14

## Context

The inspector, renderer, serializer and export all need to know what a node's properties mean.
Duplicating that knowledge per consumer guarantees drift.

## Decision

Every editable value is a `PropertyDef` with a type, a Godot-style hint, usage flags and an
optional mapping to CSS, an HTML attribute or text content. Inspector widgets are chosen from
type/hint; renderers resolve values through the same descriptor.

## Consequences

- Adding an element means declaring data, not writing inspector code.
- New widgets extend the hint vocabulary once and work everywhere.
- The model stays serializable; functions (`format`) live only in in-memory definitions.
- Raw CSS is an explicit Advanced escape hatch, not a parallel system.
