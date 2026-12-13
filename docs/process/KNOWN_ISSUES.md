# KNOWN_ISSUES

- **Status**: living
- **Owner**: maintainer
- **Update when**: a limitation is found or fixed.

## Product gaps (expected)

| ID | Issue | Impact | Plan |
| --- | --- | --- | --- |
| KI-001 | Editor still opens the legacy single document; multi-page `ProjectFile`/`PageFile` model exists in core but is not wired into the UI | No project workflow in the editor yet | M2 |
| KI-002 | Breakpoint overrides exist in core but the editor has no breakpoint UI; preview/export still use base props only (token refs format to `var(--…)`) | Can't design responsively in the editor yet | M2/M4 |
| KI-003 | Tokens/components exist in core; no token editor or component UI yet | No shared design system in the editor yet | M3 |
| KI-004 | No project folder access (FSA/ZIP) | Only localStorage + JSON download | M4 |
| KI-005 | Preview uses inline styles; export uses inline attributes | Preview and export CSS can drift | M4 |
| KI-006 | Unit tests cover `src/core` only; no component/e2e tests yet | UI regressions are manual | M2 |
| KI-007 | Element library is limited to 9 types | "Broad HTML coverage" unmet | M2 |
| KI-08 | No asset pipeline | Images are URLs only | M4 |

## Technical debt

- `src/ui/App.tsx` holds all editor state; split into a session/store when breakpoints land.
- Inspector widgets are a single switch; extract per-widget modules as hint types grow.
- History stores whole documents; fine now, revisit for large projects.

## Not bugs

- Inline styles in export are intentional for the scaffold; replaced by `styles.css` in M4.
- Dev-only npm advisories are triaged, not force-fixed.

Report bugs with the bug issue form. Security issues: see `SECURITY.md`.
