# ADR-0003: Breakpoint overrides cascade mobile-first

- **Status**: Accepted
- **Date**: 2026-12-14

## Context

Designers need to see several widths at once and change one without duplicating the whole
page. The web already has a model for this: base styles plus `min-width` media queries.

## Decision

One node tree per page. Each node has base property values and optional per-breakpoint
overrides. The effective value at a breakpoint is the nearest override at a width less than or
equal to it, falling back to the base. Breakpoints are editable presets (375/768/1280/1536)
sorted ascending. The inspector shows inherited vs overridden values, counts and an
overrides-only filter.

## Consequences

- Editing the base propagates everywhere; overrides stay small.
- Export maps directly to `@media (min-width: ...)`.
- Independent per-breakpoint designs and desktop-first cascades are deliberately not supported.
- Removing a breakpoint requires a policy for its overrides (see open question).
