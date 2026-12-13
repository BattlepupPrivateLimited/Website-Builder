# TESTING

- **Status**: draft
- **Owner**: reviewer
- **Update when**: tools, coverage expectations or commands change.

## Pyramid

1. **Unit (Vitest)** - core logic: tree operations, override resolution, token export,
   property formatting, serialization round-trips.
2. **Component (Vitest + Testing Library)** - inspector widgets, hierarchy rows,
   token/component panels, instance inspector, full-App smoke (M3).
3. **E2E (Playwright)** - real editor flows: add/edit/undo, breakpoint override, save/export.
4. **Accessibility (axe-core in Vitest, M3)** - `src/ui/a11y.test.tsx` gates the editor
   chrome at zero serious/critical violations; Playwright+axe e2e remains future work.
   jsdom cannot compute contrast — token pairs are audited manually (DESIGN_SYSTEM).

## Commands

```bash
npm run test        # Vitest unit tests (src/core)
npm run test:e2e    # once configured (Playwright, M2+)
npm run build       # type-check + build (always)
```

## Must be tested

- Base + override resolution (mobile-first, nearest smaller breakpoint, disabled breakpoints).
- Immutable tree ops (insert/remove/move/update do not mutate input).
- Serialization: project + page round-trip, unknown fields, version rejection.
- Export: CSS classes, media queries, escaping of text/attributes.
- Undo/redo across property edits and structural edits.
- Editor: keyboard-only add/edit/delete; focus after delete.

## Practices

- Test behaviour through interfaces, not implementation details.
- One vertical slice per test cycle; prefer red-green-refactor for core logic.
- Fixtures are small JSON projects in `src/**/__fixtures__` (once added).
- No snapshot tests of whole pages; assert specific output.
- A bug fix includes a regression test.

## Accessibility gates

- axe: no serious or critical violations on main editor routes and a sample export.
- Manual keyboard pass before an MVP milestone closes.
