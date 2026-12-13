# KNOWN_ISSUES

- **Status**: living
- **Owner**: maintainer
- **Update when**: a limitation is found or fixed.

## Product gaps (expected)

| ID | Issue | Impact | Plan |
| --- | --- | --- | --- |
| KI-001 | Single document only; no multi-page project model | No project workflow yet | M1/M2 |
| KI-002 | No breakpoints or overrides | Can't design responsively | M1 |
| KI-003 | No tokens or components | No shared design system | M1/M3 |
| KI-004 | No project folder access (FSA/ZIP) | Only localStorage + JSON download | M4 |
| KI-005 | Preview uses inline styles; export uses inline attributes | Preview and export CSS can drift | M4 |
| KI-006 | No tests yet | Regressions are manual | M0/M1 |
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
