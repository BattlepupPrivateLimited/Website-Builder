# KNOWN_ISSUES

- **Status**: living
- **Owner**: maintainer
- **Update when**: a limitation is found or fixed.

## Product gaps (expected)

| ID | Issue | Impact | Plan |
| --- | --- | --- | --- |
| KI-001 | Save/Load/Export buttons still round-trip the active page through the legacy single-document format; project folder IO not built | No file-based project workflow yet | M4 |
| KI-002 | Inspector edits base props and per-breakpoint overrides, but HTML export still uses base props only (no per-breakpoint CSS yet) | Exported page is not responsive yet | M4 |
| KI-003 | Canvas drag-to-move/reparent and per-internal-node instance editing not built (resize handles shipped in M3; clicks on expanded content select the instance) | Layout rearrangement is hierarchy/inspector-only; deep instance edits go through the subscene or detach | Follow-up (core `moveNode` exists) |
| KI-004 | No project folder access (FSA/ZIP) | Only localStorage + JSON download | M4 |
| KI-005 | Preview uses inline styles; export uses inline attributes | Preview and export CSS can drift | M4 |
| KI-006 | Unit/component tests cover core, render resolution and key panels; no e2e tests yet | Editor flows are regression-tested only below the browser level | M3+ |
| KI-08 | No asset pipeline | Images are URLs only | M4 |
| KI-009 | Parent-type constraints are not enforced (list items, options, table parts, captions can nest anywhere) | Invalid HTML nesting is possible; browsers repair it unpredictably on export | Follow-up (needs parent rules beyond boolean `allowChildren`) |

## Technical debt

- `src/ui/App.tsx` still orchestrates session + file handlers; extract per-domain hooks as M2 features grow.
- Inspector widgets are a single switch; extract per-widget modules as hint types grow.
- History stores whole documents; fine now, revisit for large projects.

## Not bugs

- Inline styles in export are intentional for the scaffold; replaced by `styles.css` in M4.
- Dev-only npm advisories are triaged, not force-fixed.

Report bugs with the bug issue form. Security issues: see `SECURITY.md`.
