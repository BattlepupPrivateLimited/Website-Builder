# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M5 PWA and release (GitHub milestone #6) - implemented
  per SPEC-0004 and merged (#31, squash `367b664`); live re-verification done
  (Lighthouse 100s, Install button present, offline reload renders editor).
  Docs closeout lands with this update; milestone #6 to close on merge.
- **State**: M4 merged (#26, squash `a353e65`); GitHub milestone #5 closed by
  that merge. M5 evidence: 215 Vitest tests (26 files), bundle JS 113.5 kB
  gzip / CSS 3.9 kB gzip, LHCI desktop 100s locally and live, CDP offline
  reload verified locally and against the live URL. Release workflow fixed
  2026-12-14 (org+repo permissions via API); `website-builder-v0.2.0` published.

## Done

- Vite 8 + React 19 + TypeScript scaffold.
- PWA manifest/service worker and GitHub Pages workflow.
- Editor shell: hierarchy, palette, inspector, canvas, undo/redo, autosave.
- Godot-style property contract (`PropertyDef`, hints, usage flags).
- Two renderers sharing style resolution (React canvas, HTML export).
- Docs tree with ADRs, specs, glossary and agent entry point.
- Four project subagents, `/grill-me` command, Matt Pocock skills (locked) and eight design skills.
- M1 core model (SPEC-0001, #10): breakpoints/overrides, token model + CSS export, versioned
  project/page/component formats with fixture round-trips, components with slots/expansion;
  65 Vitest unit tests. Milestone #2 and tickets #5-#9 closed.
- M2 editor loop (#18-#22): multi-page shell, side-by-side breakpoint canvas, inspector
  override badges/counts/filter, power-user interactions (multi-select, copy/paste,
  hierarchy search, zoom/pan), broad element library (39 types), Advanced `custom-css`
  escape hatch; 129 Vitest tests. Milestone #3 and tickets #12-#17 closed.
- M3 design system (SPEC-0002, #24): token editor panel +
  inspector Raw/Token binding + starter tokens, components (create-from-selection,
  blank subscenes, linked instances, exposed overrides, slot editing, detach),
  Godot-style layout props (wrap/float/position/inline/grow), canvas resize handles,
  instance expansion in canvas + minimal HTML export, axe-core accessibility gate
  (0 serious/critical; hierarchy tree ARIA and range-label fixes). Milestone #4 closed.
- Flat dark editor theme (#24, owner request): solid neutral surfaces, 1px borders,
  2px corners, solid violet accent; no gradients/translucency/shadows in chrome;
  PWA icons/favicon regenerated flat. Rules in `DESIGN_SYSTEM.md`.
- M4 project IO and export (SPEC-0003, ADR-0006): FSA project folders
  (persisted handles, stale-managed cleanup) + project ZIP via fflate,
  opening projects by folder or ZIP (legacy JSON fallback kept), asset
  import with SHA-256 dedupe/collision suffixes + canvas object-URL preview,
  IndexedDB whole-draft autosave with dirty-vs-last-explicit-save indicator,
  page metadata + project settings UI, and multi-page static site export
  (shared `styles.css` with token vars + per-breakpoint media diffs, 404,
  robots/sitemap, depth-relative asset paths). 205 Vitest tests.
- GitHub housekeeping (2026-12-14, maintainer audit): M0 milestone #1 closed (had
  zero issues, so never auto-closed), M3/M4/M5 milestones #4/#5/#6 created, `area/io`
  label added. Release workflow still red on every `main` push until a repo admin
  enables "Allow GitHub Actions to create and approve pull requests".
- M5 PWA and release (SPEC-0004, tickets #27-#30): Toolbar Install app button
  (`beforeinstallprompt`, persisted dismissal, hidden when installed),
  `registerType: 'prompt'` + update/offline toast (never reloads mid-edit),
  bundle budget script + LHCI desktop warn-only CI (Perf ≥90, A11y/BP/SEO
  ≥95), proprietary LICENSE (© 2026 Battlepup Private Limited, package
  `UNLICENSED`), product-facing README with live demo link and editor
  screenshots. Offline reload verified via CDP network emulation;
  verification record in `DEPLOYMENT.md`. Release workflow fixed same day
  (org+repo workflow permissions via API after `gh auth refresh -s admin:org`);
  first release `website-builder-v0.2.0` published via release PR #33.
- CI (build + Conventional PR title), release-please, issue forms, PR template.
- Labels, `M0 - Foundation` milestone, and a `main` ruleset requiring PR + green checks.

## Next

1. M6 editor completeness — specced (SPEC-0005, grilled R1–R6), milestone #7,
   tickets #35–#45 phased. Implementation starts in a fresh session via `/goal`
   (ticket #35 infra + 1.0 first).
2. Follow-up (post-M6 candidates): functional carousel, raw-JS Advanced,
   export-to-folder (`dist-site/`).

## Blocked / open

- Component/state-store choice (ADR needed).
