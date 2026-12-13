# KNOWN_ISSUES

- **Status**: living
- **Owner**: maintainer
- **Update when**: a limitation is found or fixed.

## Product gaps (expected)

| ID | Issue | Impact | Plan |
| --- | --- | --- | --- |
| KI-003 | Canvas drag-to-move/reparent and per-internal-node instance editing not built (resize handles shipped in M3; clicks on expanded content select the instance) | Layout rearrangement is hierarchy/inspector-only; deep instance edits go through the subscene or detach | Follow-up (core `moveNode` exists) |
| KI-006 | Unit/component tests cover core, render resolution and key panels; no e2e tests yet | Editor flows are regression-tested only below the browser level | M5+ |
| KI-007 | Deleted-asset bytes are retained in the session/draft for undo (manifest-driven writes keep folders/ZIPs clean); byte-less manifest entries block project save until re-imported | Draft storage may carry orphan bytes across reloads | Follow-up (prune orphans on draft load) |
| KI-010 | Single-file legacy export (`exportDocumentToHtml`) still inlines styles and ignores breakpoint overrides | Only the M4 site export is responsive; callers must not use the legacy path for publishable output | Follow-up (retire with legacy JSON) |
| KI-009 | Parent-type constraints are not enforced (list items, options, table parts, captions can nest anywhere) | Invalid HTML nesting is possible; browsers repair it unpredictably on export | Follow-up (needs parent rules beyond boolean `allowChildren`) |

## Technical debt

- `src/ui/App.tsx` still orchestrates session + file handlers; extract per-domain hooks as M2 features grow.
- Inspector widgets are a single switch; extract per-widget modules as hint types grow.
- History stores whole documents; fine now, revisit for large projects.

## Not bugs

- The legacy single-document export (`exportDocumentToHtml`) still uses inline styles; the publishable site export (`exportSite`, M4) uses shared `styles.css` classes.
- Dev-only npm advisories are triaged, not force-fixed.

Report bugs with the bug issue form. Security issues: see `SECURITY.md`.
