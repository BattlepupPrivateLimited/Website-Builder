# KNOWN_ISSUES

- **Status**: living
- **Owner**: maintainer
- **Update when**: a limitation is found or fixed.

## Product gaps (expected)

| ID | Issue | Impact | Plan |
| --- | --- | --- | --- |
| KI-007 | Deleted-asset bytes are retained in the session/draft for undo (manifest-driven writes keep folders/ZIPs clean); byte-less manifest entries block project save until re-imported | Draft storage may carry orphan bytes across reloads | Follow-up (prune orphans on draft load) |

Resolved by M6 (SPEC-0005): KI-003 canvas drag-to-move/reparent shipped
(palette/hierarchy/canvas drag suite, #39); KI-006 Playwright e2e golden
flows shipped (#45); KI-009 parent-type constraints shipped as hybrid hard
blocks with grandfather warnings (#38); KI-010 legacy single-file export
retired (#38, legacy JSON *loading* stays).

## Technical debt

- `src/ui/App.tsx` still orchestrates session + file handlers; extract per-domain hooks as M2 features grow.
- Inspector widgets are a single switch; extract per-widget modules as hint types grow.
- History stores whole documents; fine now, revisit for large projects.
- JS bundle budget (SPEC-0008 A1): initial JS measured at 126.7 kB gzip /
  130 kB (`budget:strict` green) after lazy splitting; watch headroom —
  new always-on editor code must stay out of the initial graph or be
  offset by further splits.
- Align/distribute geometry reads live canvas rects (DOM-based, App-side);
  a pure-geometry core version would make it unit-testable without a frame.

## Not bugs

- The publishable site export (`exportSite`, M4) uses shared `styles.css`
  classes; the retired legacy single-file export is gone (M6 #38).
- Dev-only npm advisories are triaged, not force-fixed.

Report bugs with the bug issue form. Security issues: see `SECURITY.md`.
